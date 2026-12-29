import { notFound, portalRoute } from "@/app/lib/portalApi";
import { downloadFile, getResume } from "@/app/lib/panelStore";
import { extractResumePhoto } from "@/app/lib/resumePhoto";

export const runtime = "nodejs";

/** The photo inside the resume, or an empty 204 response when it has none. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; resumeId: string }> },
) {
  return portalRoute(async () => {
    const { id, resumeId } = await params;
    const resume = await getResume(id, resumeId);
    if (!resume) return notFound();

    const photo = await extractResumePhoto(await downloadFile(resume.file), resume.file.kind);
    // A stored resume never changes, so the browser can reuse the answer.
    // Raise ?v= in RequirementWorkspace.tsx when the way photos are found changes.
    const headers = {
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    };
    return photo
      ? new Response(new Uint8Array(photo), {
          headers: { ...headers, "Content-Type": "image/jpeg" },
        })
      : new Response(null, { status: 204, headers });
  });
}
