import { json, notFound, portalRoute } from "@/app/lib/portalApi";
import { getRequirement, getResume, updateResume } from "@/app/lib/panelStore";
import {
  AnalysisError,
  aiIsConfigured,
  analyseResume,
} from "@/app/lib/resumeAnalysis";

export const runtime = "nodejs";
export const maxDuration = 120;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string; resumeId: string }> },
) {
  return portalRoute(async () => {
    const { id, resumeId } = await params;
    const [requirement, resume] = await Promise.all([
      getRequirement(id),
      getResume(id, resumeId),
    ]);
    if (!requirement || !resume) return notFound();
    if (!aiIsConfigured()) {
      return json({ error: "Add OPENAI_API_KEY to enable analysis." }, 503);
    }
    if (!requirement.roles) {
      return json({ error: "The job description has not been read yet." }, 409);
    }

    try {
      const { score, analysis } = await analyseResume(requirement.roles, resume.file);
      const updated = await updateResume(resume.id, {
        status: "done",
        score,
        analysis,
        error: null,
      });
      return updated ? json({ resume: updated }) : notFound();
    } catch (error) {
      if (!(error instanceof AnalysisError)) throw error;
      // A failed re-check must not wipe out an earlier good result.
      if (resume.status === "done") return json({ error: error.message }, 502);
      const updated = await updateResume(resume.id, {
        status: "failed",
        error: error.message,
      });
      return updated ? json({ resume: updated }) : notFound();
    }
  });
}
