"use client";

// import Link from "next/link"; // Needed by the "Forgot password?" link below.
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { errorMessage, sendJson } from "./api";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [isOpening, startOpening] = useTransition();
  const busy = isSending || isOpening;

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    setIsSending(true);
    try {
      await sendJson("/session", "POST", {
        email: form.get("email"),
        password: form.get("password"),
      });
      startOpening(() => router.refresh());
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <form className="vr-card vr-login" method="post" onSubmit={signIn}>
      <h1>Sign in</h1>
      <p className="vr-muted">Client requirements are only visible to the Auxgens team.</p>
      <label className="vr-field">
        Email
        <input name="email" type="email" autoComplete="username" required />
      </label>
      <label className="vr-field">
        Password
        <input name="password" type="password" autoComplete="current-password" required />
      </label>
      {error && <p className="vr-error" role="alert">{error}</p>}
      <button className="vr-button" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      {/* Temporarily hidden.
      <Link className="vr-link" href="/view-requirements/forgot-password">
        Forgot password?
      </Link>
      */}
    </form>
  );
}
