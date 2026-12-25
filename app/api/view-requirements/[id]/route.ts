import { json, notFound, portalRoute, readJson } from "@/app/lib/portalApi";
import {
  deleteRequirement,
  getRequirement,
  updateRequirement,
} from "@/app/lib/panelStore";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return portalRoute(async () => {
    const { status } = await readJson(request);
    if (status !== "open" && status !== "closed") {
      return json({ error: "Unknown status." }, 400);
    }
    const requirement = await updateRequirement((await params).id, { status });
    return requirement ? json({ status: requirement.status }) : notFound();
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return portalRoute(async () => {
    const requirement = await getRequirement((await params).id);
    if (!requirement) return notFound();
    await deleteRequirement(requirement);
    return json({ success: true });
  });
}
