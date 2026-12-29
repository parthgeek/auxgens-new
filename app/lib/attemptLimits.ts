import { createHash } from "node:crypto";
import { attemptIsAllowed } from "./portalSession";

function clientIp(request: Request) {
  // Vercel sets the first header itself. Elsewhere, only the last entry of
  // x-forwarded-for is added by our own proxy; earlier ones can be made up.
  const forwarded =
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for")?.split(",").at(-1) ??
    "unknown";
  return forwarded.split(",")[0].trim();
}

/** Limits by address and by account. Stored hashed, as both are personal data. */
export async function withinLimits(
  request: Request,
  action: "sign-in" | "reset" | "set-password",
  email?: string,
) {
  const windowSeconds = action === "reset" ? 60 * 60 : 15 * 60;
  const allow = (kind: string, value: string, limit: number) =>
    attemptIsAllowed(
      createHash("sha256").update(`${action}:${kind}:${value}`).digest("hex"),
      limit,
      windowSeconds,
    );
  if (!(await allow("ip", clientIp(request), action === "reset" ? 10 : 20))) return false;
  return !email || allow("email", email, action === "reset" ? 5 : 30);
}
