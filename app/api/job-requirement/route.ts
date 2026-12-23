import { createHash } from "node:crypto";
import nodemailer from "nodemailer";
import { NextResponse } from "next/server";
import {
  acceptedFileTypes,
  fileKindFromName,
  formatBytes,
  requirementFieldLimits,
  uploadLimits,
  type AcceptedFileKind,
} from "@/app/submit-requirement/requirementConfig";

export const runtime = "nodejs";

type RequirementPayload = {
  name: string;
  email: string;
  company: string;
  description: string;
  turnstileToken: string;
};

type ValidatedFile = {
  filename: string;
  content: Buffer;
  contentType: string;
  kind: AcceptedFileKind;
  size: number;
};

type SmtpError = Error & {
  code?: string;
  responseCode?: number;
};

type RateLimitEntry = {
  timestamps: number[];
};

type TurnstileResult = {
  success?: boolean;
  action?: string;
  hostname?: string;
};

const allowedFieldKeys = new Set([
  "name",
  "email",
  "company",
  "description",
  "website",
  "startedAt",
  "turnstileToken",
  "files",
]);
const emailPattern =
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const namePattern = /^[\p{L}\p{M}][\p{L}\p{M}\p{N} .,'’()-]*$/u;
// Multipart framing and text fields (including a pasted description) on top
// of the files themselves.
const maxRequestBytes = uploadLimits.maxTotalBytes + 160 * 1024;
const minimumCompletionTimeMs = 3_000;
const maximumCompletionTimeMs = 24 * 60 * 60 * 1_000;

const globalRateLimitState = globalThis as typeof globalThis & {
  __auxgensRequirementRateLimits?: Map<string, RateLimitEntry>;
};
const rateLimits =
  globalRateLimitState.__auxgensRequirementRateLimits ??
  new Map<string, RateLimitEntry>();
globalRateLimitState.__auxgensRequirementRateLimits = rateLimits;

function json(
  body: Record<string, unknown>,
  status = 200,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[character] ?? character,
  );
}

function singleLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function readString(
  value: FormDataEntryValue | null,
  minLength: number,
  maxLength: number,
) {
  if (value === null) {
    return minLength === 0 ? "" : null;
  }
  if (typeof value !== "string" || value.length > maxLength + 40) {
    return null;
  }
  const normalized = value.normalize("NFKC").trim();
  if (!normalized && minLength === 0) {
    return "";
  }
  return normalized.length >= minLength && normalized.length <= maxLength
    ? normalized
    : null;
}

function isValidEmail(email: string) {
  const [localPart] = email.split("@");
  return (
    emailPattern.test(email) &&
    localPart.length <= 64 &&
    !localPart.startsWith(".") &&
    !localPart.endsWith(".") &&
    !localPart.includes("..")
  );
}

function isSmtpAuthError(error: unknown): error is SmtpError {
  if (!(error instanceof Error)) {
    return false;
  }
  const smtpError = error as SmtpError;
  return smtpError.code === "EAUTH" || smtpError.responseCode === 534;
}

function requestOriginIsAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }

  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  const configuredOrigins = (process.env.CONTACT_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (configuredOrigins.includes(parsedOrigin.origin)) {
    return true;
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0];
  const requestHost = forwardedHost?.trim() || request.headers.get("host");
  return Boolean(requestHost && parsedOrigin.host === requestHost);
}

function getClientIp(request: Request) {
  const forwarded =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for") ??
    request.headers.get("x-real-ip") ??
    "unknown";
  return forwarded.split(",")[0].trim().slice(0, 100) || "unknown";
}

function hashKey(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}

function takeRateLimit(key: string, maximum: number, windowMs: number) {
  const now = Date.now();
  const entry = rateLimits.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter(
    (timestamp) => timestamp > now - windowMs,
  );

  if (entry.timestamps.length >= maximum) {
    const retryAfterMs = entry.timestamps[0] + windowMs - now;
    return Math.max(1, Math.ceil(retryAfterMs / 1_000));
  }

  entry.timestamps.push(now);
  rateLimits.set(key, entry);

  if (rateLimits.size > 5_000) {
    for (const [storedKey, storedEntry] of rateLimits) {
      if (storedEntry.timestamps.at(-1)! < now - maximumCompletionTimeMs) {
        rateLimits.delete(storedKey);
      }
    }
  }

  return 0;
}

async function verifyTurnstile(
  token: string,
  clientIp: string,
  expectedHostname: string,
): Promise<boolean | "misconfigured"> {
  const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
  const secretKey = process.env.TURNSTILE_SECRET_KEY;

  if (!siteKey && !secretKey) {
    return true;
  }
  if (!siteKey || !secretKey) {
    return "misconfigured";
  }
  if (!token) {
    return false;
  }

  try {
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          secret: secretKey,
          response: token,
          ...(clientIp !== "unknown" ? { remoteip: clientIp } : {}),
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      },
    );
    const result = (await response.json()) as TurnstileResult;
    return Boolean(
      result.success &&
        result.action === "job_requirement" &&
        result.hostname === expectedHostname,
    );
  } catch (error) {
    console.error("Job requirement security verification failed:", error);
    return false;
  }
}

const oleSignature = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const zipSignature = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** Checks the file's real contents, not just the name the browser sent. */
function contentMatchesKind(content: Buffer, kind: AcceptedFileKind) {
  switch (kind) {
    case "pdf":
      return content.subarray(0, 1024).includes("%PDF-");
    case "doc":
      return content.subarray(0, 8).equals(oleSignature);
    case "docx":
      return (
        content.subarray(0, 4).equals(zipSignature) &&
        content.includes("word/")
      );
  }
}

function safeFilename(name: string, kind: AcceptedFileKind) {
  const base = name
    .normalize("NFKC")
    .replace(/[\\/]/g, "_")
    .replace(/[\u0000-\u001F\u007F"<>|:*?]/g, "")
    .trim()
    .slice(0, 120);
  const extension = acceptedFileTypes[kind].extensions[0];
  return base.toLowerCase().endsWith(extension)
    ? base
    : `${base || "job-requirement"}${extension}`;
}

async function readFiles(
  entries: FormDataEntryValue[],
): Promise<ValidatedFile[] | string> {
  const files = entries.filter((entry): entry is File => typeof entry !== "string");

  if (files.length !== entries.length || files.length === 0) {
    return "Please attach at least one job requirement document.";
  }
  if (files.length > uploadLimits.maxFiles) {
    return `Please attach no more than ${uploadLimits.maxFiles} files.`;
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > uploadLimits.maxTotalBytes) {
    return `Attachments must total ${formatBytes(uploadLimits.maxTotalBytes)} or less.`;
  }

  const validated: ValidatedFile[] = [];
  for (const file of files) {
    const kind = fileKindFromName(file.name);
    if (!kind || file.size === 0) {
      return "Only PDF, DOC, or DOCX files can be uploaded.";
    }

    const content = Buffer.from(await file.arrayBuffer());
    if (!contentMatchesKind(content, kind)) {
      return `“${singleLine(file.name).slice(0, 60)}” does not look like a valid ${acceptedFileTypes[kind].label} file.`;
    }

    validated.push({
      filename: safeFilename(file.name, kind),
      content,
      contentType: acceptedFileTypes[kind].mime,
      kind,
      size: content.length,
    });
  }

  return validated;
}

function parseFields(form: FormData): RequirementPayload | null {
  const limits = requirementFieldLimits;
  const name = readString(form.get("name"), limits.name.min, limits.name.max);
  const email = readString(form.get("email"), 3, limits.email.max);
  const company = readString(
    form.get("company"),
    limits.company.min,
    limits.company.max,
  );
  const description = readString(
    form.get("description"),
    0,
    limits.description.max,
  );
  const turnstileToken = readString(form.get("turnstileToken"), 0, 2_048);

  if (
    description === null ||
    (description !== "" && description.length < limits.description.min) ||
    /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/u.test(description ?? "")
  ) {
    return null;
  }

  if (
    !name ||
    !namePattern.test(name) ||
    !email ||
    !isValidEmail(email) ||
    !company ||
    turnstileToken === null
  ) {
    return null;
  }

  return {
    name,
    email: `${email.slice(0, email.lastIndexOf("@"))}@${email
      .slice(email.lastIndexOf("@") + 1)
      .toLowerCase()}`,
    company,
    description,
    turnstileToken,
  };
}

export async function POST(request: Request) {
  if (!requestOriginIsAllowed(request)) {
    return json({ error: "This request could not be accepted." }, 403);
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("multipart/form-data")) {
    return json({ error: "This request could not be accepted." }, 415);
  }
  const declaredLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declaredLength) && declaredLength > maxRequestBytes) {
    return json(
      {
        error: `Attachments must total ${formatBytes(uploadLimits.maxTotalBytes)} or less.`,
      },
      413,
    );
  }

  const clientIp = getClientIp(request);
  const ipRetryAfter =
    clientIp === "unknown"
      ? 0
      : takeRateLimit(`ip:${hashKey(clientIp)}`, 5, 15 * 60 * 1_000);
  if (ipRetryAfter) {
    return json(
      { error: "Too many submissions were sent. Please try again later." },
      429,
      { "Retry-After": String(ipRetryAfter) },
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "The submission could not be read." }, 400);
  }

  if ([...form.keys()].some((key) => !allowedFieldKeys.has(key))) {
    return json({ error: "This request could not be accepted." }, 400);
  }

  // Silently accept honeypot submissions so simple bots do not learn to retry.
  const website = form.get("website");
  if (typeof website === "string" && website.trim()) {
    return json({ success: true });
  }

  const now = Date.now();
  const startedAt = Number(form.get("startedAt"));
  if (
    !Number.isSafeInteger(startedAt) ||
    startedAt > now - minimumCompletionTimeMs ||
    startedAt < now - maximumCompletionTimeMs
  ) {
    return json(
      { error: "Please wait a moment, refresh the page, and try again." },
      400,
    );
  }

  const payload = parseFields(form);
  if (!payload) {
    return json(
      { error: "Please complete all required fields with valid details." },
      400,
    );
  }

  const fileEntries = form.getAll("files");
  if (fileEntries.length > 0 && payload.description) {
    return json(
      { error: "Please either upload a document or paste a description, not both." },
      400,
    );
  }
  if (fileEntries.length === 0 && !payload.description) {
    return json(
      { error: "Please upload a document or paste your job description." },
      400,
    );
  }

  const files = payload.description ? [] : await readFiles(fileEntries);
  if (typeof files === "string") {
    return json({ error: files }, 400);
  }

  const turnstileResult = await verifyTurnstile(
    payload.turnstileToken,
    clientIp,
    new URL(request.headers.get("origin")!).hostname,
  );
  if (turnstileResult === "misconfigured") {
    console.error(
      "Job requirement Turnstile requires both NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY.",
    );
    return json({ error: "The security check is temporarily unavailable." }, 503);
  }
  if (!turnstileResult) {
    return json(
      { error: "The security check failed. Please refresh and try again." },
      400,
    );
  }

  const contentFingerprint = payload.description
    ? hashKey(payload.description)
    : hashKey(files.map((file) => hashKey(file.content)).join(":"));
  const emailRetryAfter = takeRateLimit(
    `email:${hashKey(payload.email.toLowerCase())}`,
    5,
    60 * 60 * 1_000,
  );
  const duplicateRetryAfter = takeRateLimit(
    `duplicate:${hashKey(`${payload.email}\n${contentFingerprint}`)}`,
    1,
    60 * 60 * 1_000,
  );
  const retryAfter = Math.max(emailRetryAfter, duplicateRetryAfter);
  if (retryAfter) {
    return json(
      { error: "This requirement was already received. Please try again later." },
      429,
      { "Retry-After": String(retryAfter) },
    );
  }

  const smtpUser = process.env.SMTP_USER;
  const smtpPass = process.env.SMTP_PASS?.replace(/\s+/g, "");
  const smtpHost = process.env.SMTP_HOST ?? "smtp.gmail.com";
  const smtpPort = Number(process.env.SMTP_PORT ?? "587");
  const smtpSecure = process.env.SMTP_SECURE === "true";

  if (!smtpUser || !smtpPass || !Number.isInteger(smtpPort)) {
    console.error("Job requirement SMTP configuration is incomplete.");
    return json(
      { error: "Submissions are temporarily unavailable. Please try again shortly." },
      503,
    );
  }

  const recipient =
    process.env.REQUIREMENTS_TO ?? process.env.CONTACT_TO ?? smtpUser;
  const fromAddress = process.env.SMTP_FROM ?? `Auxgens <${smtpUser}>`;
  const safeName = singleLine(payload.name);
  const safeCompany = singleLine(payload.company);

  const details: [string, string][] = [
    ["Name", payload.name],
    ["Email", payload.email],
    ["Company", payload.company],
    [
      "Job description",
      payload.description
        ? "Pasted below"
        : files
            .map((file) => `${file.filename} (${formatBytes(file.size)})`)
            .join(", "),
    ],
  ];

  const detailsHtml = details
    .map(
      ([label, value]) =>
        `<tr>
          <td style="padding:8px 16px 8px 0;color:#667085;vertical-align:top">${escapeHtml(label)}</td>
          <td style="padding:8px 0;color:#101828;font-weight:600">${escapeHtml(value)}</td>
        </tr>`,
    )
    .join("");

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpSecure,
    requireTLS: smtpHost === "smtp.gmail.com" && !smtpSecure,
    auth: { user: smtpUser, pass: smtpPass },
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  });

  try {
    await transporter.sendMail({
      from: fromAddress,
      to: recipient,
      envelope: { from: smtpUser, to: recipient },
      replyTo: { name: safeName, address: payload.email },
      subject: `Job requirement: ${safeCompany} (${safeName})`,
      text: [
        "A new job requirement was uploaded through the Auxgens website.",
        "",
        ...details.map(([label, value]) => `${label}: ${value}`),
        ...(payload.description
          ? ["", "Job description:", payload.description]
          : []),
      ].join("\n"),
      html: `
        <div style="font-family:Arial,sans-serif;max-width:680px;margin:0 auto;color:#101828">
          <h1 style="font-size:24px;margin:0 0 16px">New job requirement</h1>
          <p style="color:#475467">A client shared a job requirement through the Auxgens website. ${payload.description ? "Their job description is included below." : "The documents are attached to this email."}</p>
          <table style="border-collapse:collapse;margin:24px 0">${detailsHtml}</table>
          ${
            payload.description
              ? `<h2 style="font-size:16px;margin:24px 0 8px">Job description</h2>
          <div style="padding:16px;background:#f2f4f7;border-radius:8px;white-space:pre-wrap;line-height:1.6">${escapeHtml(payload.description)}</div>`
              : ""
          }
        </div>
      `,
      attachments: files.map((file) => ({
        filename: file.filename,
        content: file.content,
        contentType: file.contentType,
      })),
    });

    return json({ success: true });
  } catch (error) {
    if (isSmtpAuthError(error)) {
      console.error("Job requirement SMTP authentication failed.");
    } else {
      console.error("Job requirement email delivery failed:", error);
    }
    return json(
      { error: "We could not send your requirement. Please try again shortly." },
      isSmtpAuthError(error) ? 503 : 502,
    );
  } finally {
    transporter.close();
  }
}
