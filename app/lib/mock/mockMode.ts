/**
 * TEMPORARY: sample mode for /view-requirements until Supabase is connected.
 * To remove it, delete app/lib/mock and app/lib/panelStore.ts, point the
 * panelStore imports at requirementStore, and drop the mock branches in
 * resumeAnalysis.ts and PanelShell.tsx.
 */
import { storeIsConfigured } from "../requirementStore";

/** Development only, so the live site can never show or accept sample data. */
export function mockModeIsOn() {
  return process.env.NODE_ENV === "development" && !storeIsConfigured();
}
