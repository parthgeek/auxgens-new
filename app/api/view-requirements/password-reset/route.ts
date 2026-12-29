import { after } from "next/server";
import { withinLimits } from "@/app/lib/attemptLimits";
import { authRoute, json, readEmail, readJson } from "@/app/lib/portalApi";
import { sendPasswordReset } from "@/app/lib/portalSession";

export const runtime = "nodejs";

/** Emails a reset link. The answer never reveals whether the account exists. */
export async function POST(request: Request) {
  return authRoute(request, async () => {
    const email = readEmail((await readJson(request)).email);
    if (!email) return json({ error: "Enter a valid email address." }, 400);
    if (!(await withinLimits(request, "reset", email))) {
      return json({ error: "Too many requests. Please try again in an hour." }, 429);
    }
    // Sent after replying, so the response time gives nothing away either.
    after(() =>
      sendPasswordReset(email).catch((error) =>
        console.error("Password reset email failed:", error),
      ),
    );
    return json({ success: true });
  });
}
