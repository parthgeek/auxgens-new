"use client";

export default function PanelError({ reset }: { reset: () => void }) {
  return (
    <main className="vr-page">
      <div className="wrap">
        <div className="vr-empty">
          <h1>The requirements could not be loaded</h1>
          <p>Please try again. If this continues, check the server log.</p>
          <button type="button" className="vr-button" onClick={reset}>
            Try again
          </button>
        </div>
      </div>
    </main>
  );
}
