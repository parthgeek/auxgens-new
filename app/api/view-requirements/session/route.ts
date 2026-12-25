import { json, readJson } from "@/app/lib/portalApi";
import {
  credentialsAreValid,
  endSession,
  portalIsConfigured,
  startSession,
} from "@/app/lib/portalSession";

export const runtime = "nodejs";

const windowMs = 15 * 60 * 1_000;
const maximumFailures = 10;
const failures = new Map<string, number[]>();

function recentFailures(key: string) {
  const recent = (failures.get(key) ?? []).filter(
    (timestamp) => timestamp > Date.now() - windowMs,
  );
  if (recent.length) failures.set(key, recent);
  else failures.delete(key);
  return recent;
}

function clientIp(request: Request) {
  const forwarded =
    request.headers.get("cf-connecting-ip") ??
    request.headers.get("x-vercel-forwarded-for") ??
    request.headers.get("x-forwarded-for") ??
    "unknown";
  return forwarded.split(",")[0].trim().slice(0, 100);
}

export async function POST(request: Request) {
  if (!portalIsConfigured()) {
    console.error(
      "Set PORTAL_EMAIL, PORTAL_PASSWORD and PORTAL_SESSION_SECRET (32+ characters) to enable sign-in.",
    );
    return json({ error: "Sign-in has not been set up yet." }, 503);
  }

  const ip = clientIp(request);
  if (recentFailures(ip).length >= maximumFailures) {
    return json({ error: "Too many attempts. Please try again in 15 minutes." }, 429);
  }

  const { email, password } = await readJson(request);
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !credentialsAreValid(email, password)
  ) {
    if (failures.size > 5_000) [...failures.keys()].forEach(recentFailures);
    failures.set(ip, [...recentFailures(ip), Date.now()]);
    return json({ error: "The email or password is incorrect." }, 401);
  }

  failures.delete(ip);
  await startSession();
  return json({ success: true });
}

export async function DELETE() {
  await endSession();
  return json({ success: true });
}
