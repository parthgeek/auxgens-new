import type { ReactNode } from "react";
import Nav from "../components/Nav";
import { mockModeIsOn } from "../lib/mock/mockMode";
import { isSignedIn } from "../lib/portalSession";
import { storeIsConfigured } from "../lib/panelStore";
import { aiIsMocked } from "../lib/resumeAnalysis";
import LoginForm from "./LoginForm";
import "./panel.css";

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
        <p className="vr-notice">
          <strong>Sample mode.</strong> Supabase is not connected, so anything you add is
          lost when the server restarts.
          {aiIsMocked() && " Match scores are invented and do not reflect the files you upload."}
        </p>
        {page}
      </>
    ) : (
      page
    );
  }

  return (
    <>
      <Nav />
      <main className="vr-page">
        <div className="wrap">{content}</div>
      </main>
    </>
  );
}
