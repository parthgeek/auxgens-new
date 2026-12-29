import type { ReactNode } from "react";
import Nav from "../components/Nav";
import { mockModeIsOn } from "../lib/mock/mockMode";
import { isSignedIn } from "../lib/portalSession";
import { storeIsConfigured } from "../lib/panelStore";
import { aiIsMocked } from "../lib/resumeAnalysis";
import LoginForm from "./LoginForm";
import "./panel.css";

export function PanelFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <Nav />
      <main className="vr-page">
        <div className="wrap">{children}</div>
      </main>
    </>
  );
}

/**
 * Wraps every panel page. `load` runs only for a signed-in user, so page data
 * can never reach the browser without a session.
 */
export default async function PanelShell({ load }: { load: () => Promise<ReactNode> }) {
  let content: ReactNode;
  if (!(await isSignedIn())) {
    content = <LoginForm />;
  } else if (!storeIsConfigured()) {
    content = (
      <div className="vr-empty">
        <h1>Storage is not connected</h1>
        <p>
          Run <code>supabase/requirements.sql</code> in Supabase, then set{" "}
          <code>NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
          <code>SUPABASE_SERVICE_ROLE_KEY</code> on the server.
        </p>
      </div>
    );
  } else {
    const page = await load();
    content = mockModeIsOn() ? (
      <>
      
        {page}
      </>
    ) : (
      page
    );
  }

  return <PanelFrame>{content}</PanelFrame>;
}
