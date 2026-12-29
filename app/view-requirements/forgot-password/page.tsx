import type { Metadata } from "next";
import { PanelFrame } from "../PanelShell";
import ForgotPasswordForm from "./ForgotPasswordForm";

export const metadata: Metadata = {
  title: "Reset password | Auxgens",
  robots: { index: false, follow: false },
};

export default function ForgotPasswordPage() {
  return (
    <PanelFrame>
      <ForgotPasswordForm />
    </PanelFrame>
  );
}
