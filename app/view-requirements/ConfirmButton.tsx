"use client";

import { useState } from "react";

/** A destructive action that asks once, in place, before running. */
export default function ConfirmButton({
  label,
  question,
  onConfirm,
}: {
  label: string;
  question: string;
  onConfirm: () => Promise<void>;
}) {
  const [isAsking, setIsAsking] = useState(false);
  const [isRunning, setIsRunning] = useState(false);

  if (!isAsking) {
    return (
      <button type="button" className="vr-link vr-danger" onClick={() => setIsAsking(true)}>
        {label}
      </button>
    );
  }

  return (
    <span className="vr-confirm">
      {question}
      <button
        type="button"
        className="vr-link vr-danger"
        disabled={isRunning}
        onClick={async () => {
          setIsRunning(true);
          await onConfirm();
          setIsRunning(false);
          setIsAsking(false);
        }}
      >
        {isRunning ? "Deleting…" : "Yes, delete"}
      </button>
      <button
        type="button"
        className="vr-link"
        autoFocus
        disabled={isRunning}
        onClick={() => setIsAsking(false)}
      >
        Keep
      </button>
    </span>
  );
}
