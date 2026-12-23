"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHRISTMAS_VIDEO_SRC, CHRISTMAS_WISH_STORAGE_KEY } from "../../data/festive";

const OPEN_DELAY_MS = 1400;

export default function ChristmasWish() {
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const lastFocus = useRef<HTMLElement | null>(null);

  // Show once per browser session, shortly after the first page loads.
  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(CHRISTMAS_WISH_STORAGE_KEY) === "1";
    } catch {
      /* storage unavailable: still show it */
    }
    if (seen) return;
    const t = window.setTimeout(() => {
      lastFocus.current = document.activeElement as HTMLElement | null;
      setOpen(true);
      try {
        sessionStorage.setItem(CHRISTMAS_WISH_STORAGE_KEY, "1");
      } catch {
        /* ignore */
      }
    }, OPEN_DELAY_MS);
    return () => window.clearTimeout(t);
  }, []);

  const close = useCallback(() => {
    setClosing(true);
    videoRef.current?.pause();
    window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      lastFocus.current?.focus?.();
    }, 280);
  }, []);

  // Try to play with sound; browsers block that without a prior click, so
  // fall back to muted autoplay and offer a "tap for sound" control.
  useEffect(() => {
    if (!open) return;
    const video = videoRef.current;
    if (!video) return;
    video.muted = false;
    video
      .play()
      .then(() => setMuted(false))
      .catch(() => {
        video.muted = true;
        setMuted(true);
        video.play().catch(() => {});
      });
  }, [open]);

  // Lock page scroll, close on Escape, keep Tab focus inside the dialog.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>("button");
        if (!focusables.length) return;
        const first = focusables[0];
        const lastEl = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          lastEl.focus();
        } else if (!e.shiftKey && document.activeElement === lastEl) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setMuted(video.muted);
    if (video.paused) video.play().catch(() => {});
  };

  const replay = () => {
    const video = videoRef.current;
    if (!video) return;
    setEnded(false);
    video.currentTime = 0;
    video.play().catch(() => {});
  };

  if (!open) return null;

  return (
    <div
      className={`xmas-wish${closing ? " is-closing" : ""}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={dialogRef}
        className="xmas-wish-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Season's greetings from Auxgens"
      >
        <button
          ref={closeRef}
          type="button"
          className="xmas-wish-close"
          onClick={close}
          aria-label="Close Christmas greeting"
        >
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          </svg>
        </button>

        <div className="xmas-wish-frame">
          <video
            ref={videoRef}
            className="xmas-wish-video"
            src={CHRISTMAS_VIDEO_SRC}
            playsInline
            preload="auto"
            onEnded={() => setEnded(true)}
            onPlay={() => setEnded(false)}
          />

          {!ended && (
            <button
              type="button"
              className="xmas-wish-sound"
              onClick={toggleSound}
              aria-label={muted ? "Turn sound on" : "Mute"}
              aria-pressed={!muted}
            >
              {muted ? (
                <>
                  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                    <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
                    <path d="M16.5 9.5l5 5m0-5l-5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                  </svg>
                  <span>Tap for sound</span>
                </>
              ) : (
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
                  <path
                    d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12"
                    stroke="currentColor"
                    strokeWidth="2"
                    fill="none"
                    strokeLinecap="round"
                  />
                </svg>
              )}
            </button>
          )}

          {ended && (
            <div className="xmas-wish-end">
              <div className="xmas-wish-end-actions">
                <button type="button" className="xmas-wish-btn" onClick={replay}>
                  Watch again
                </button>
                <button type="button" className="xmas-wish-btn is-ghost" onClick={close}>
                  Continue to site
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
