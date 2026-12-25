"use client";

import { useState } from "react";
import { callApi, errorMessage } from "./api";

export default function SignOutButton() {
  const [error, setError] = useState("");

  async function signOut() {
    try {
      await callApi("/session", { method: "DELETE" });
      window.location.assign("/view-requirements");
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }

  return (
    <>
      {error && <span className="vr-error" role="alert">{error}</span>}
      <button type="button" className="vr-button vr-secondary" onClick={signOut}>
        Sign out
      </button>
    </>
  );
}
