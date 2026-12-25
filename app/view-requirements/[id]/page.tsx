import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getRequirement, listResumes } from "@/app/lib/panelStore";
import { aiIsConfigured } from "@/app/lib/resumeAnalysis";
import PanelShell from "../PanelShell";
import RequirementWorkspace from "./RequirementWorkspace";

export const metadata: Metadata = {
  title: "Requirement | Auxgens",
  robots: { index: false, follow: false },
};

export default async function RequirementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <PanelShell
      load={async () => {
        const requirement = await getRequirement(id);
        if (!requirement) notFound();
        return (
          <RequirementWorkspace
            requirement={requirement}
            initialResumes={await listResumes(id)}
            aiReady={aiIsConfigured()}
          />
        );
      }}
    />
  );
}
