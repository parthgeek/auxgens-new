import { json, notFound, portalRoute } from "@/app/lib/portalApi";
import { getRequirement, updateRequirement } from "@/app/lib/panelStore";
import {
  AnalysisError,
  aiIsConfigured,
  extractRoles,
} from "@/app/lib/resumeAnalysis";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Reads the job description once; every resume is scored against the result. */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  return portalRoute(async () => {
    const requirement = await getRequirement((await params).id);
    if (!requirement) return notFound();
    if (requirement.roles) return json({ roles: requirement.roles });
    if (!aiIsConfigured()) {
      return json({ error: "Add OPENAI_API_KEY to enable analysis." }, 503);
    }
    try {
      const roles = await extractRoles(requirement);
      await updateRequirement(requirement.id, { roles });
      return json({ roles });
    } catch (error) {
      if (error instanceof AnalysisError) return json({ error: error.message }, 502);
      throw error;
    }
  });
}
