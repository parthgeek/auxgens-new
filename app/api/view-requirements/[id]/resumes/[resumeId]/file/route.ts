import { fileResponse, notFound, portalRoute } from "@/app/lib/portalApi";
import { getResume } from "@/app/lib/panelStore";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; resumeId: string }> },
) {
  return portalRoute(async () => {
    const { id, resumeId } = await params;
    const resume = await getResume(id, resumeId);
    return resume ? fileResponse(resume.file) : notFound();
  });
}
