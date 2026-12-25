/*
 * The snow drift along the bottom edge of the screen.
 *
 * - Flakes that reach the bottom are added to a height map, so the drift grows
 *   for as long as the visitor stays put.
 * - Scrolling breaks the drift into chunks that drop off the screen.
 * - Moving the pointer through the drift sweeps that part away as powder.
 */

const COL = 4; // px of screen width per height-map column
const BRUSH = 60; // px swept clear on each side of the pointer
const MAX_STEP = 6; // steepest height difference between columns before it slumps
const SCROLL_THRESHOLD = 2; // px of scrolling that shakes the drift off
const SETTLE_DELAY = 15; // frames after scrolling before snow settles again
const MAX_POWDER = 260;

type Chunk = {
  x: number; // centre
  tops: number[];
  height: number;
  y: number; // distance fallen
  vy: number;
  angle: number;
  spin: number;
  delay: number;
};

type Powder = { x: number; y: number; vx: number; vy: number; r: number; life: number };

export function smoothNoise(n: number): Float32Array {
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

export function createSnowGround(ctx: CanvasRenderingContext2D, sprite: HTMLCanvasElement) {
  let vh = 0;
  let maxH = 0;
  let heights = new Float32Array(0);
  let limits = new Float32Array(0);
  let chunks: Chunk[] = [];
  let powder: Powder[] = [];
  let scrollAnchor = window.scrollY;
  let settleIn = 0;
  let pointer: { x: number; y: number } | null = null;
  let swept: { x: number; y: number } | null = null; // pointer at the last sweep

  const resize = (width: number, height: number) => {
    vh = height;
    maxH = Math.max(36, Math.min(84, height * 0.09));
    const n = Math.ceil(width / COL) + 1;
    if (n !== heights.length) {
      const next = new Float32Array(n);
      next.set(heights.subarray(0, n));
      heights = next;
    }
    // Uneven ceiling, so a full drift has gentle dunes instead of a flat top.
    const noise = smoothNoise(n);
    limits = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      limits[i] = maxH * (0.78 + 0.22 * noise[i]);
      heights[i] = Math.min(heights[i], limits[i]);
    }
  };

  const heightAt = (x: number) =>
    heights[Math.max(0, Math.min(heights.length - 1, Math.round(x / COL)))];

  /** Catches a flake that has reached the drift. Returns true if it landed. */
  const catchFlake = (x: number, y: number, r: number) => {
    if (y < vh - heightAt(x)) return false;
    // While scrolling nothing settles: flakes just fall past the edge.
    if (settleIn > 0) return y > vh + 10;
    const center = x / COL;
    const from = Math.max(0, Math.floor(center) - 9);
    const to = Math.min(heights.length - 1, Math.ceil(center) + 9);
    for (let i = from; i <= to; i++) {
      const d = (i - center) / 4;
      heights[i] = Math.min(limits[i], heights[i] + r * Math.exp(-d * d));
    }
    return true;
  };

  const addPowder = (x: number, y: number, vx: number, vy: number) => {
    if (powder.length >= MAX_POWDER) return;
    powder.push({ x, y, vx, vy, r: 1.2 + Math.random() * 2.4, life: 1 });
  };

  const shed = () => {
    let i = 0;
    while (i < heights.length - 1) {
      const end = Math.min(heights.length - 1, i + 10 + Math.floor(Math.random() * 16));
      const tops = Array.from(heights.subarray(i, end + 1));
      const height = Math.max(...tops);
      if (height > 1) {
        const x = ((i + end) / 2) * COL;
        chunks.push({
          x,
          tops,
          height,
          y: 0,
          vy: Math.random() * 0.8,
          angle: 0,
          spin: (Math.random() - 0.5) * 0.012,
          delay: Math.random() * 9,
        });
        const puffs = Math.ceil(height / 16);
        for (let k = 0; k < puffs; k++) {
          addPowder(
            x + (Math.random() - 0.5) * (end - i) * COL,
            vh - height * Math.random(),
            (Math.random() - 0.5) * 2,
            -Math.random() * 2.2,
          );
        }
      }
      i = end;
    }
    heights.fill(0);
  };

  const sweepAt = (x: number, y: number, push: number) => {
    const here = heightAt(x);
    if (here < 1 || y < vh - here - 4) return;
    const from = Math.max(0, Math.ceil((x - BRUSH) / COL));
    const to = Math.min(heights.length - 1, Math.floor((x + BRUSH) / COL));
    for (let i = from; i <= to; i++) {
      // Fully clear in the middle, rising softly at the rim of the brush.
      const rim = Math.max(0, (Math.abs(i * COL - x) / BRUSH - 0.65) / 0.35);
      const left = Math.min(heights[i], maxH * rim * rim);
      const removed = heights[i] - left;
      heights[i] = left;
      if (Math.random() < removed / 28) {
        addPowder(
          i * COL,
          vh - left - Math.random() * removed,
          push + (Math.random() - 0.5) * 2.4,
          -0.6 - Math.random() * 2.6,
        );
      }
    }
  };

  const sweep = () => {
    if (!pointer) return;
    // Follow the whole path since the last frame so fast moves leave no gaps.
    const start = swept ?? pointer;
    const dx = pointer.x - start.x;
    const dy = pointer.y - start.y;
    const steps = Math.max(1, Math.ceil(Math.abs(dx) / 12));
    const push = Math.max(-3, Math.min(3, dx * 0.12));
    for (let s = 1; s <= steps; s++) {
      sweepAt(start.x + (dx * s) / steps, start.y + (dy * s) / steps, push);
    }
    swept = { ...pointer };
  };

  const update = (f: number, scrollY: number) => {
    settleIn = Math.max(0, settleIn - f);
    if (Math.abs(scrollY - scrollAnchor) > SCROLL_THRESHOLD) {
      scrollAnchor = scrollY;
      settleIn = SETTLE_DELAY;
      shed();
    }
    sweep();

    // Let steep walls slump into their neighbours.
    for (let i = 0; i < heights.length - 1; i++) {
      const diff = heights[i] - heights[i + 1];
      const excess = Math.abs(diff) - MAX_STEP;
      if (excess > 0) {
        const move = excess * 0.25 * Math.sign(diff);
        heights[i] -= move;
        heights[i + 1] += move;
      }
    }

    for (const c of chunks) {
      c.delay -= f;
      if (c.delay > 0) continue;
      c.vy += 0.32 * f;
      c.y += c.vy * f;
      c.angle += c.spin * f;
    }
    chunks = chunks.filter((c) => c.y < c.height + 30);

    for (const p of powder) {
      p.vy += 0.14 * f;
      p.x += p.vx * f;
      p.y += p.vy * f;
      p.life -= 0.016 * f;
    }
    powder = powder.filter((p) => p.life > 0 && p.y < vh + 10);
  };

  /** Fills the area between a row of heights and the ground at `baseY`. */
  const fillDrift = (tops: ArrayLike<number>, x0: number, baseY: number) => {
    const n = tops.length;
    const surface = new Path2D();
    surface.moveTo(x0, baseY - tops[0]);
    for (let i = 0; i < n - 1; i++) {
      surface.quadraticCurveTo(
        x0 + i * COL,
        baseY - tops[i],
        x0 + (i + 0.5) * COL,
        baseY - (tops[i] + tops[i + 1]) / 2,
      );
    }
    surface.lineTo(x0 + (n - 1) * COL, baseY - tops[n - 1]);
    const body = new Path2D(surface);
    body.lineTo(x0 + (n - 1) * COL, baseY + 12);
    body.lineTo(x0, baseY + 12);
    body.closePath();
    const grad = ctx.createLinearGradient(0, baseY - maxH, 0, baseY);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.6, "#f6fafd");
    grad.addColorStop(1, "#dfe9f3");
    ctx.fillStyle = grad;
    ctx.fill(body);
    // Faint outline along the top so the drift reads on the site's white sections.
    ctx.strokeStyle = "rgba(150, 176, 202, 0.6)";
    ctx.lineWidth = 1;
    ctx.stroke(surface);
  };

  const draw = () => {
    ctx.globalAlpha = 1;
    if (heights.some((h) => h > 0.3)) fillDrift(heights, 0, vh);
    for (const c of chunks) {
      ctx.save();
      ctx.translate(c.x, vh + c.y);
      ctx.rotate(c.angle);
      fillDrift(c.tops, (-(c.tops.length - 1) * COL) / 2, 0);
      ctx.restore();
    }
    for (const p of powder) {
      const d = p.r * 3.2;
      ctx.globalAlpha = Math.min(1, p.life * 1.6);
      ctx.drawImage(sprite, p.x - d / 2, p.y - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
  };

  // The canvas ignores pointer events (links under it stay clickable), so the
  // pointer is tracked on the window instead.
  const onPointerMove = (e: PointerEvent) => {
    pointer = { x: e.clientX, y: e.clientY };
  };
  const onPointerGone = () => {
    pointer = null;
    swept = null;
  };
  const root = document.documentElement;
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointercancel", onPointerGone);
  root.addEventListener("pointerleave", onPointerGone);

  const destroy = () => {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointercancel", onPointerGone);
    root.removeEventListener("pointerleave", onPointerGone);
  };

  return { resize, catchFlake, update, draw, destroy };
}
