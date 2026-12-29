"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { passwordMinimum, passwordProblem } from "@/app/lib/passwordRules";
import { errorMessage, sendJson } from "../api";

type Result = { saved: true } | { saved: false; reason: string; token: string };

export default function SetPasswordForm({
  initialToken,
  initialType,
}: {
  initialToken: string;
  initialType: "invite" | "recovery";
}) {
  const [link, setLink] = useState({ token: initialToken, type: initialType });
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);

  // Keep the one-time token out of the address bar and browser history.
  useEffect(() => {
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    const problem =
      passwordProblem(password) ??
      (password === form.get("confirm") ? null : "The two passwords do not match.");
    setError(problem ?? "");
    if (problem) return;

    setIsSaving(true);
    try {
      const result = await sendJson<Result>("/password", "POST", { ...link, password });
      if (result.saved) {
        setIsSaved(true);
      } else {
        setLink({ token: result.token, type: "recovery" });
        setError(result.reason);
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSaving(false);
    }
  }

  if (isSaved) {
    return (
      <div className="vr-card vr-login">
        <h1>Password saved</h1>
        <p role="status">You can now sign in with your new password.</p>
        <Link className="vr-link" href="/view-requirements">Sign in</Link>
      </div>
    );
  }

  const requestLink = (
    <Link className="vr-link" href="/view-requirements/forgot-password">
      Request a new link
    </Link>
  );

  if (!link.token) {
    return (
      <div className="vr-card vr-login">
        <h1>Link not valid</h1>
        <p>Open the full link from your email, or ask for another one.</p>
        {requestLink}
      </div>
    );
  }

  return (
    <form className="vr-card vr-login" method="post" onSubmit={submit}>
      <h1>Set your password</h1>
      <label className="vr-field">
        New password
        <input
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={passwordMinimum}
          aria-describedby="password-rule"
          required
        />
      </label>
      <p id="password-rule" className="vr-muted">At least {passwordMinimum} characters.</p>
      <label className="vr-field">
        Repeat password
        <input name="confirm" type="password" autoComplete="new-password" required />
      </label>
      {error && <p className="vr-error" role="alert">{error}</p>}
      <button className="vr-button" disabled={isSaving}>
        {isSaving ? "Saving…" : "Save password"}
      </button>
      {requestLink}
    </form>
  );
}
