import { json, notFound, portalRoute, readJson } from "@/app/lib/portalApi";
import { deleteResume, getResume, updateResume } from "@/app/lib/panelStore";
import { decisions } from "@/app/lib/requirementTypes";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string; resumeId: string }> };

export async function PATCH(request: Request, { params }: Context) {
  return portalRoute(async () => {
    const { id, resumeId } = await params;
    const body = await readJson(request);
    const decision = decisions.find((value) => value === body.decision);
    if (!decision) return json({ error: "Unknown decision." }, 400);

    const resume = await getResume(id, resumeId);
    if (!resume) return notFound();
    return json({ resume: await updateResume(resume.id, { decision }) });
  });
}

export async function DELETE(_request: Request, { params }: Context) {
  return portalRoute(async () => {
    const { id, resumeId } = await params;
    const resume = await getResume(id, resumeId);
    if (!resume) return notFound();
    await deleteResume(resume);
    return json({ success: true });
  });
}
