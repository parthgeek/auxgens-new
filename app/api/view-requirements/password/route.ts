import { withinLimits } from "@/app/lib/attemptLimits";
import { passwordProblem } from "@/app/lib/passwordRules";
import { authRoute, json, readJson } from "@/app/lib/portalApi";
import { setPasswordFromLink } from "@/app/lib/portalSession";

export const runtime = "nodejs";

/** Sets a password using the one-time link from an invite or reset email. */
export async function POST(request: Request) {
  return authRoute(request, async () => {
    const { token, type, password } = await readJson(request);
    if (
      typeof token !== "string" ||
      !token ||
      token.length > 200 ||
      (type !== "invite" && type !== "recovery")
    ) {
      return json({ error: "This link is not valid." }, 400);
    }
    const problem = passwordProblem(password);
    if (typeof password !== "string" || problem) return json({ error: problem }, 400);
    if (!(await withinLimits(request, "set-password"))) {
      return json({ error: "Too many attempts. Please try again in 15 minutes." }, 429);
    }

    const result = await setPasswordFromLink(token, type, password);
    if (result.status === "expired") {
      return json({ error: "This link has expired or was already used. Request a new one." }, 410);
    }
    // Not an HTTP error: the page needs the replacement token to try again.
    return json(
      result.status === "saved"
        ? { saved: true }
        : { saved: false, reason: result.reason, token: result.token },
    );
  });
}
