import type { Metadata } from "next";
import { listRequirements } from "../lib/panelStore";
import PanelShell from "./PanelShell";
import RequirementList from "./RequirementList";

export const metadata: Metadata = {
  title: "Client Requirements | Auxgens",
  robots: { index: false, follow: false },
};

export default function ViewRequirementsPage() {
  return (
    <PanelShell
      load={async () => <RequirementList requirements={await listRequirements()} />}
    />
  );
}
