"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { SNOW_CAP_SELECTORS } from "../../data/festive";

/*
 * Site-wide snowfall with snow that piles up on the top edge of cards.
 *
 * - Falling flakes are drawn on one fixed, full-viewport canvas.
 * - Each card gets its own small "cap" canvas holding a height map. The caps
 *   live in an absolutely positioned layer in document coordinates, so they
 *   scroll natively with the page (no lag) and are not clipped by cards that
 *   use `overflow: hidden`.
 * - Front-layer flakes that hit a cap's surface are absorbed and raise the
 *   height map where they landed, so the snow visibly accumulates over time.
 */

const BUCKET = 3; // px of card width per height-map column
const PAD_X = 5; // room for the cap's soft shadow
const PAD_TOP = 4;
const LIP = 5; // how far snow may droop over the card's top edge
const MIN_CARD_WIDTH = 110;
const MIN_CARD_HEIGHT = 50;

type Cap = {
  el: HTMLElement;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  heights: Float32Array;
  limits: Float32Array;
  lip: Float32Array;
  width: number;
  maxH: number;
  inView: boolean;
  rect: DOMRect | null;
  docX: number;
  docY: number;
  shown: boolean;
  dirty: boolean;
};

type Flake = {
  x: number;
  y: number;
  r: number;
  vy: number;
  sway: number;
  phase: number;
  spin: number;
  drift: number;
  front: boolean;
  alpha: number;
};

function makeFlakeSprite(): HTMLCanvasElement {
  const size = 48;
  const sprite = document.createElement("canvas");
  sprite.width = size;
  sprite.height = size;
  const g = sprite.getContext("2d")!;
  const c = size / 2;
  const grad = g.createRadialGradient(c, c, 0, c, c, c);
  // White core with a cool grey-blue halo so flakes stay visible on the
  // site's light backgrounds as well as on the dark sections.
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.97)");
  grad.addColorStop(0.62, "rgba(240,246,252,0.8)");
  grad.addColorStop(0.8, "rgba(176,198,220,0.16)");
  grad.addColorStop(1, "rgba(176,198,220,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return sprite;
}

function smoothNoise(n: number): Float32Array {
  const out = new Float32Array(n);
  const p1 = Math.random() * Math.PI * 2;
  const p2 = Math.random() * Math.PI * 2;
  const p3 = Math.random() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1);
    out[i] =
      0.5 * Math.sin(t * 6.3 + p1) +
      0.3 * Math.sin(t * 15.1 + p2) +
      0.2 * Math.sin(t * 31.7 + p3);
  }
  return out;
}

function capMaxHeight(width: number) {
  const ceiling = window.innerWidth < 640 ? 11 : 16;
  return Math.max(7, Math.min(ceiling, width * 0.05));
}

function buildShape(width: number, maxH: number) {
  const n = Math.max(2, Math.ceil(width / BUCKET) + 1);
  const limits = new Float32Array(n);
  const lip = new Float32Array(n);
  const zone = Math.min(width / 2, 14 + maxH);
  for (let i = 0; i < n; i++) {
    const x = Math.min(width, i * BUCKET);
    const d = Math.min(x, width - x);
    // Rounded shoulders: snow thins out towards the card's edges.
    const k = Math.min(1, d / zone);
    limits[i] = maxH * Math.sin((k * Math.PI) / 2);
  }
  const wobble = smoothNoise(n);
  for (let i = 0; i < n; i++) {
    lip[i] = 1.2 + Math.max(0, wobble[i]) * (LIP - 1.2);
  }
  return { n, limits, lip };
}

export default function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rescanRef = useRef<() => void>(() => {});
  const pathname = usePathname();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sprite = makeFlakeSprite();

    const layer = document.createElement("div");
    layer.className = "snow-cap-layer";
    layer.setAttribute("aria-hidden", "true");
    document.body.appendChild(layer);

    const caps = new Map<HTMLElement, Cap>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const cap = caps.get(entry.target as HTMLElement);
          if (cap) cap.inView = entry.isIntersecting;
        }
      },
      { rootMargin: "160px 0px" },
    );

    let dpr = 1;
    let vw = 0;
    let vh = 0;
    let flakes: Flake[] = [];

    const newFlake = (fromTop: boolean): Flake => {
      const front = Math.random() < 0.45;
      const r = front ? 1.9 + Math.random() * 1.8 : 0.9 + Math.random() * 1.1;
      return {
        x: Math.random() * vw,
        y: fromTop ? -10 - Math.random() * 40 : Math.random() * vh,
        r,
        vy: (front ? 0.55 : 0.32) + Math.random() * 0.45 + r * 0.08,
        sway: 0.25 + Math.random() * 0.55,
        phase: Math.random() * Math.PI * 2,
        spin: 0.008 + Math.random() * 0.018,
        drift: (Math.random() - 0.5) * 0.25,
        front,
        alpha: front ? 0.85 + Math.random() * 0.15 : 0.45 + Math.random() * 0.25,
      };
    };

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      vw = window.innerWidth;
      vh = window.innerHeight;
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const target = reduceMotion ? 0 : Math.round(Math.min(150, Math.max(28, (vw * vh) / 9500)));
      if (flakes.length > target) flakes.length = target;
      while (flakes.length < target) flakes.push(newFlake(false));
      for (const cap of caps.values()) cap.width = -1; // force re-measure
    };

    const sizeCap = (cap: Cap, width: number) => {
      const maxH = capMaxHeight(width);
      const { n, limits, lip } = buildShape(width, maxH);
      const old = cap.heights;
      const heights = new Float32Array(n);
      if (old.length > 1 && cap.width > 0) {
        // Resample existing snow onto the new width.
        for (let i = 0; i < n; i++) {
          const src = (i / (n - 1)) * (old.length - 1);
          const a = Math.floor(src);
          const b = Math.min(old.length - 1, a + 1);
          const v = old[a] + (old[b] - old[a]) * (src - a);
          heights[i] = Math.min(limits[i], v * (maxH / cap.maxH));
        }
      } else {
        // Fresh card: start with a light dusting that then builds up.
        const noise = smoothNoise(n);
        const base = reduceMotion ? 0.7 : 0.42;
        for (let i = 0; i < n; i++) {
          heights[i] = limits[i] * Math.max(0.12, base + noise[i] * 0.12);
        }
      }
      cap.heights = heights;
      cap.limits = limits;
      cap.lip = lip;
      cap.width = width;
      cap.maxH = maxH;
      const cssW = width + PAD_X * 2;
      const cssH = PAD_TOP + maxH + LIP + 3;
      cap.canvas.style.width = `${cssW}px`;
      cap.canvas.style.height = `${cssH}px`;
      cap.canvas.width = Math.round(cssW * dpr);
      cap.canvas.height = Math.round(cssH * dpr);
      cap.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cap.docX = -1e9; // vertical offset depends on maxH: force a reposition
      cap.dirty = true;
    };

    const drawCap = (cap: Cap) => {
      const { ctx: c, heights, lip, width, maxH } = cap;
      const n = heights.length;
      const base = PAD_TOP + maxH;
      c.clearRect(0, 0, width + PAD_X * 2, base + LIP + 3);

      const px = (i: number) => PAD_X + Math.min(width, i * BUCKET);
      const topY = (i: number) => base - heights[i];
      const lipY = (i: number) => base + lip[i] * Math.min(1, heights[i] / (maxH * 0.45));

      c.beginPath();
      c.moveTo(px(0), base);
      for (let i = 0; i < n - 1; i++) {
        const mx = (px(i) + px(i + 1)) / 2;
        const my = (topY(i) + topY(i + 1)) / 2;
        c.quadraticCurveTo(px(i), topY(i), mx, my);
      }
      c.lineTo(px(n - 1), topY(n - 1));
      c.lineTo(px(n - 1), base);
      for (let i = n - 1; i > 0; i--) {
        const mx = (px(i) + px(i - 1)) / 2;
        const my = (lipY(i) + lipY(i - 1)) / 2;
        c.quadraticCurveTo(px(i), lipY(i), mx, my);
      }
      c.lineTo(px(0), base);
      c.closePath();

      const grad = c.createLinearGradient(0, PAD_TOP, 0, base + LIP);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.7, "#f8fbfe");
      grad.addColorStop(1, "#e3ecf5");
      c.save();
      c.shadowColor = "rgba(60, 92, 124, 0.26)";
      c.shadowBlur = 4;
      c.shadowOffsetY = 1.5;
      c.fillStyle = grad;
      c.fill();
      c.restore();
      // Crisp, faint outline on the upper surface for definition on white cards.
      c.strokeStyle = "rgba(170, 192, 214, 0.55)";
      c.lineWidth = 0.75;
      c.stroke();
      cap.dirty = false;
    };

    const deposit = (cap: Cap, localX: number, amount: number) => {
      const { heights, limits } = cap;
      const n = heights.length;
      const center = localX / BUCKET;
      const i0 = Math.max(0, Math.floor(center) - 4);
      const i1 = Math.min(n - 1, Math.ceil(center) + 4);
      for (let i = i0; i <= i1; i++) {
        const d = (i - center) / 2.2;
        heights[i] = Math.min(limits[i], heights[i] + amount * Math.exp(-d * d));
      }
      // Let steep bumps slump into their neighbours so piles stay soft.
      const s0 = Math.max(0, i0 - 6);
      const s1 = Math.min(n - 2, i1 + 6);
      for (let pass = 0; pass < 2; pass++) {
        for (let i = s0; i <= s1; i++) {
          const diff = heights[i] - heights[i + 1];
          const excess = Math.abs(diff) - 1.1;
          if (excess > 0) {
            const move = (excess / 2) * Math.sign(diff);
            heights[i] -= move;
            heights[i + 1] = Math.min(limits[i + 1], heights[i + 1] + move);
          }
        }
      }
      cap.dirty = true;
    };

    const surfaceAt = (cap: Cap, localX: number) => {
      const i = Math.max(0, Math.min(cap.heights.length - 1, Math.round(localX / BUCKET)));
      return cap.heights[i];
    };

    const register = (el: HTMLElement) => {
      if (caps.has(el) || el.dataset.snowCap === "off") return;
      if (el.closest(".snow-cap-layer")) return;
      const capCanvas = document.createElement("canvas");
      capCanvas.className = "snow-cap";
      const capCtx = capCanvas.getContext("2d");
      if (!capCtx) return;
      layer.appendChild(capCanvas);
      const cap: Cap = {
        el,
        canvas: capCanvas,
        ctx: capCtx,
        heights: new Float32Array(0),
        limits: new Float32Array(0),
        lip: new Float32Array(0),
        width: -1,
        maxH: 0,
        inView: false,
        rect: null,
        docX: -1e9,
        docY: -1e9,
        shown: false,
        dirty: true,
      };
      caps.set(el, cap);
      io.observe(el);
    };

    const unregister = (cap: Cap) => {
      io.unobserve(cap.el);
      cap.canvas.remove();
      caps.delete(cap.el);
    };

    const rescan = () => {
      for (const cap of caps.values()) {
        if (!cap.el.isConnected) unregister(cap);
      }
      document.querySelectorAll<HTMLElement>(SNOW_CAP_SELECTORS).forEach(register);
    };
    rescanRef.current = rescan;

    let scanTimer: number | undefined;
    const mo = new MutationObserver((records) => {
      if (records.every((r) => r.target === layer || layer.contains(r.target))) return;
      window.clearTimeout(scanTimer);
      scanTimer = window.setTimeout(rescan, 350);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    resize();
    rescan();
    window.addEventListener("resize", resize);

    let raf = 0;
    let last = performance.now();
    let time = 0;

    const frame = (now: number) => {
      const f = Math.min((now - last) / 16.667, 3);
      last = now;
      time += f;

      const sx = window.scrollX;
      const sy = window.scrollY;
      const navBottom = document.querySelector(".nav")?.getBoundingClientRect().bottom ?? 0;

      // 1. Measure and place caps that are on (or near) screen.
      const active: Cap[] = [];
      for (const cap of caps.values()) {
        if (!cap.inView) {
          cap.rect = null;
          continue;
        }
        const rect = cap.el.getBoundingClientRect();
        const pending = cap.el.closest(".anim.will-animate:not(.visible)") !== null;
        const usable = rect.width >= MIN_CARD_WIDTH && rect.height >= MIN_CARD_HEIGHT && !pending;
        if (usable !== cap.shown) {
          cap.shown = usable;
          cap.canvas.classList.toggle("is-shown", usable);
        }
        if (!usable) {
          cap.rect = null;
          continue;
        }
        if (Math.abs(rect.width - cap.width) > 0.5) sizeCap(cap, rect.width);
        const docX = rect.left + sx;
        const docY = rect.top + sy;
        if (Math.abs(docX - cap.docX) > 0.1 || Math.abs(docY - cap.docY) > 0.1) {
          cap.docX = docX;
          cap.docY = docY;
          cap.canvas.style.transform = `translate3d(${docX - PAD_X}px, ${docY - PAD_TOP - cap.maxH}px, 0)`;
        }
        cap.rect = rect;
        active.push(cap);
      }

      // 2. Move and draw falling flakes; front flakes can land on caps.
      ctx.clearRect(0, 0, vw, vh);
      const wind = Math.sin(time * 0.0035) * 0.35 + Math.sin(time * 0.0011) * 0.2;
      for (let k = 0; k < flakes.length; k++) {
        const p = flakes[k];
        const prevY = p.y;
        p.phase += p.spin * f;
        p.y += p.vy * f;
        p.x += (p.drift + wind * (p.front ? 1 : 0.6) + Math.sin(p.phase) * p.sway) * f;

        if (p.front) {
          for (let c = 0; c < active.length; c++) {
            const cap = active[c];
            const rect = cap.rect!;
            if (p.x < rect.left || p.x >= rect.right) continue;
            const localX = p.x - rect.left;
            const surface = rect.top - surfaceAt(cap, localX);
            if (surface < navBottom) continue;
            if (prevY < surface && p.y >= surface) {
              deposit(cap, localX, p.r * 0.95);
              flakes[k] = newFlake(true);
              break;
            }
          }
          if (flakes[k] !== p) continue;
        }

        if (p.y > vh + 10) flakes[k] = newFlake(true);
        else if (p.x < -10) p.x = vw + 10;
        else if (p.x > vw + 10) p.x = -10;

        const d = p.r * 3.2;
        ctx.globalAlpha = p.alpha;
        ctx.drawImage(sprite, p.x - d / 2, p.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;

      // 3. Redraw caps whose snow changed.
      for (let c = 0; c < active.length; c++) {
        if (active[c].dirty) drawCap(active[c]);
      }

      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(scanTimer);
      window.removeEventListener("resize", resize);
      mo.disconnect();
      io.disconnect();
      layer.remove();
      rescanRef.current = () => {};
    };
  }, []);

  // Client-side navigation swaps the page's cards: pick up the new ones.
  useEffect(() => {
    const t = window.setTimeout(() => rescanRef.current(), 120);
    return () => window.clearTimeout(t);
  }, [pathname]);

  return <canvas ref={canvasRef} className="snowfall-canvas" aria-hidden="true" />;
}
