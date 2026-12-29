import type { Metadata } from "next";
import { PanelFrame } from "../PanelShell";
import SetPasswordForm from "./SetPasswordForm";

export const metadata: Metadata = {
  title: "Set password | Auxgens",
  robots: { index: false, follow: false },
  // The address holds a one-time token, so never pass it to other sites.
  referrer: "no-referrer",
};

/**
 * Opened from invite and reset emails. The link is only used up when the form
 * is sent, so email scanners that open links cannot spend it.
 */
export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { token_hash: token, type } = await searchParams;
  return (
    <PanelFrame>
      <SetPasswordForm
        initialToken={typeof token === "string" ? token : ""}
        initialType={type === "invite" ? "invite" : "recovery"}
      />
    </PanelFrame>
  );
}
