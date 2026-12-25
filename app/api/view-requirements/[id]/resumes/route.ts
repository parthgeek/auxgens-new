import { readFiles } from "@/app/lib/documents";
import { json, notFound, portalRoute } from "@/app/lib/portalApi";
import { createResume, getRequirement } from "@/app/lib/panelStore";

export const runtime = "nodejs";

/** Stores one resume. The panel sends a batch as separate requests so each
 *  file gets the host's full body limit and fails or succeeds on its own. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return portalRoute(async () => {
    const requirement = await getRequirement((await params).id);
    if (!requirement) return notFound();

    const form = await request.formData().catch(() => null);
    if (!form) return json({ error: "The upload could not be read." }, 400);

    const files = await readFiles(form.getAll("file").slice(0, 1));
    if (typeof files === "string") return json({ error: files }, 400);

    const resume = await createResume(requirement.id, files[0]);
    return resume
      ? json({ resume }, 201)
      : json({ error: "This resume has already been uploaded here." }, 409);
  });
}
