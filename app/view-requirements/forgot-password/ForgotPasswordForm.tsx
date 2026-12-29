"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { errorMessage, sendJson } from "../api";

export default function ForgotPasswordForm() {
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [sentTo, setSentTo] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email"));
    setError("");
    setIsSending(true);
    try {
      await sendJson("/password-reset", "POST", { email });
      setSentTo(email);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSending(false);
    }
  }

  const back = (
    <Link className="vr-link" href="/view-requirements">
      Back to sign in
    </Link>
  );

  if (sentTo) {
    return (
      <div className="vr-card vr-login">
        <h1>Check your email</h1>
        <p role="status">
          If {sentTo} has an account, a link to set a new password is on its way.
        </p>
        {back}
      </div>
    );
  }

  return (
    <form className="vr-card vr-login" method="post" onSubmit={submit}>
      <h1>Reset password</h1>
      <p className="vr-muted">We will email you a link to set a new one.</p>
      <label className="vr-field">
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      {error && <p className="vr-error" role="alert">{error}</p>}
      <button className="vr-button" disabled={isSending}>
        {isSending ? "Sending…" : "Send link"}
      </button>
      {back}
    </form>
  );
}
