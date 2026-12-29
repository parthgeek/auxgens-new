import { NextResponse } from "next/server";
import { acceptedFileTypes } from "@/app/submit-requirement/requirementConfig";
import { mockModeIsOn } from "./mock/mockMode";
import { isSignedIn, portalIsConfigured } from "./portalSession";
import { downloadFile, storeIsConfigured } from "./panelStore";
import type { StoredFile } from "./requirementTypes";

export function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export const notFound = () => json({ error: "This item no longer exists." }, 404);

async function safely(handler: () => Promise<Response>) {
  try {
    return await handler();
  } catch (error) {
    console.error("Requirements panel request failed:", error);
    return json({ error: "Something went wrong. Please try again." }, 502);
  }
}

/** Runs a handler only for signed-in users and turns failures into clean errors. */
export async function portalRoute(handler: () => Promise<Response>) {
  return safely(async () => {
    if (!(await isSignedIn())) {
      return json({ error: "Your session has ended. Please sign in again." }, 401);
    }
    if (!storeIsConfigured()) {
      return json({ error: "Storage is not connected yet." }, 503);
    }
    return handler();
  });
}

/** For sign-in and password routes, which must work without a session. */
export async function authRoute(request: Request, handler: () => Promise<Response>) {
  // Stops another site from signing a visitor in or out.
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return json({ error: "This request is not allowed." }, 403);
  }
  if (!mockModeIsOn() && !portalIsConfigured()) {
    console.error(
      "Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SERVICE_ROLE_KEY to enable sign-in.",
    );
    return json({ error: "Sign-in has not been set up yet." }, 503);
  }
  return safely(handler);
}

export function readEmail(value: unknown) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export async function readJson(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
}

export async function fileResponse(file: StoredFile) {
  const content = await downloadFile(file);
  // Browsers can only preview PDFs; Word files are downloaded.
  const disposition = file.kind === "pdf" ? "inline" : "attachment";
  return new Response(new Uint8Array(content), {
    headers: {
      "Content-Type": acceptedFileTypes[file.kind].mime,
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.filename).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
