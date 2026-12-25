import { fileResponse, notFound, portalRoute } from "@/app/lib/portalApi";
import { getRequirement } from "@/app/lib/panelStore";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
) {
  return portalRoute(async () => {
    const { id, index } = await params;
    const file = (await getRequirement(id))?.files[Number(index)];
    return file ? fileResponse(file) : notFound();
  });
}
