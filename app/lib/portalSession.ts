import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

const cookieName = "auxgens_portal";
const sessionSeconds = 12 * 60 * 60;

function portalConfig() {
  const email = process.env.PORTAL_EMAIL?.trim().toLowerCase();
  const password = process.env.PORTAL_PASSWORD;
  const secret = process.env.PORTAL_SESSION_SECRET;
  return email && password && secret && secret.length >= 32
    ? { email, password, secret }
    : null;
}

type PortalConfig = NonNullable<ReturnType<typeof portalConfig>>;

export function portalIsConfigured() {
  return portalConfig() !== null;
}

function safeEqual(a: string, b: string) {
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

// The credentials are part of the signature, so changing the email or
// password signs everyone out.
function sign(config: PortalConfig, expires: string) {
  return createHmac("sha256", config.secret)
    .update(JSON.stringify([expires, config.email, config.password]))
    .digest("hex");
}

export function credentialsAreValid(email: string, password: string) {
  const config = portalConfig();
  if (!config) return false;
  const emailMatches = safeEqual(email.trim().toLowerCase(), config.email);
  const passwordMatches = safeEqual(password, config.password);
  return emailMatches && passwordMatches;
}

export async function startSession() {
  const config = portalConfig();
  if (!config) throw new Error("Portal sign-in is not configured.");
  const expires = String(Date.now() + sessionSeconds * 1_000);
  (await cookies()).set(cookieName, `${expires}.${sign(config, expires)}`, {
    httpOnly: true,
    // Lax keeps the cookie off cross-site POST, PATCH and DELETE requests.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: sessionSeconds,
  });
}

export async function endSession() {
  (await cookies()).delete(cookieName);
}

export async function isSignedIn() {
  const value = (await cookies()).get(cookieName)?.value;
  const config = portalConfig();
  if (!value || !config) return false;
  const [expires, signature] = value.split(".");
  return Boolean(
    signature &&
      safeEqual(signature, sign(config, expires)) &&
      Number(expires) > Date.now(),
  );
}
