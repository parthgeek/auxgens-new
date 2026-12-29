import { withinLimits } from "@/app/lib/attemptLimits";
import { authRoute, json, readEmail, readJson } from "@/app/lib/portalApi";
import { endSession, signIn } from "@/app/lib/portalSession";

export const runtime = "nodejs";

const tooMany = () => json({ error: "Too many attempts. Please try again in 15 minutes." }, 429);

export async function POST(request: Request) {
  return authRoute(request, async () => {
    const body = await readJson(request);
    const email = readEmail(body.email);
    const { password } = body;
    if (!email || typeof password !== "string" || !password || password.length > 200) {
      return json({ error: "The email or password is incorrect." }, 401);
    }
    if (!(await withinLimits(request, "sign-in", email))) return tooMany();

    switch (await signIn(email, password)) {
      case "ok":
        return json({ success: true });
      case "busy":
        return tooMany();
      case "no-access":
        return json({ error: "This account does not have access to client requirements." }, 403);
      case "invalid":
        return json({ error: "The email or password is incorrect." }, 401);
    }
  });
}

export async function DELETE(request: Request) {
  return authRoute(request, async () => {
    await endSession();
    return json({ success: true });
  });
}
