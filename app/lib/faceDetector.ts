import { faceModel } from "./faceModel";

/**
 * Finds upright, front-facing faces. A TypeScript version of pico.js,
 * Copyright (c) Nenad Markus, MIT License, https://github.com/nenadmarkus/picojs
 * It runs on our server, so resumes are not sent anywhere for this.
 */

export type Face = { x: number; y: number; size: number; score: number };
type Greyscale = { pixels: Uint8Array; width: number; height: number };

function loadModel() {
  const bytes = Buffer.from(faceModel, "base64");
  const leaves = 2 ** bytes.readInt32LE(8);
  const trees = bytes.readInt32LE(12);
  const tests = new Int8Array(trees * leaves * 4);
  const scores = new Float32Array(trees * leaves);
  const thresholds = new Float32Array(trees);
  let position = 16;
  for (let tree = 0; tree < trees; tree += 1) {
    // Tests are numbered from 1, so each tree's first four slots stay empty.
    for (let index = 4; index < leaves * 4; index += 1) {
      tests[tree * leaves * 4 + index] = bytes.readInt8(position++);
    }
    for (let leaf = 0; leaf < leaves; leaf += 1, position += 4) {
      scores[tree * leaves + leaf] = bytes.readFloatLE(position);
    }
    thresholds[tree] = bytes.readFloatLE(position);
    position += 4;
  }
  return { leaves, trees, tests, scores, thresholds };
}

let model: ReturnType<typeof loadModel> | undefined;

/** Above 0 when the square centred on x, y could be a face. */
function scoreAt({ pixels, width }: Greyscale, x: number, y: number, size: number) {
  const { leaves, trees, tests, scores, thresholds } = (model ??= loadModel());
  const row = y * 256;
  const column = x * 256;
  let total = 0;
  for (let tree = 0; tree < trees; tree += 1) {
    const root = tree * leaves * 4;
    let node = 1;
    while (node < leaves) {
      const test = root + node * 4;
      const first =
        pixels[((row + tests[test] * size) >> 8) * width + ((column + tests[test + 1] * size) >> 8)];
      const second =
        pixels[((row + tests[test + 2] * size) >> 8) * width + ((column + tests[test + 3] * size) >> 8)];
      node = node * 2 + (first <= second ? 1 : 0);
    }
    total += scores[tree * leaves + node - leaves];
    if (total <= thresholds[tree]) return -1;
  }
  return total - thresholds[trees - 1];
}

function overlap(a: Face, b: Face) {
  const across = (p: number, q: number) =>
    Math.max(0, Math.min(p + a.size / 2, q + b.size / 2) - Math.max(p - a.size / 2, q - b.size / 2));
  const shared = across(a.x, b.x) * across(a.y, b.y);
  return shared / (a.size ** 2 + b.size ** 2 - shared);
}

/** Every face found, most certain first. */
export function findFaces(image: Greyscale, minimumSize: number, maximumSize: number): Face[] {
  const hits: Face[] = [];
  for (let scale = minimumSize; scale <= maximumSize; scale *= 1.1) {
    const size = Math.floor(scale);
    const step = Math.max(1, Math.floor(size * 0.08));
    const edge = Math.floor(size / 2 + 1);
    for (let y = edge; y <= image.height - edge; y += step) {
      for (let x = edge; x <= image.width - edge; x += step) {
        const score = scoreAt(image, x, y, size);
        if (score > 0) hits.push({ x, y, size, score });
      }
    }
  }

  // A real face is hit many times over; merge those and add up their scores.
  hits.sort((a, b) => b.score - a.score);
  const faces: Face[] = [];
  let left = hits;
  while (left.length > 0) {
    const [best] = left;
    const group = left.filter((hit) => hit === best || overlap(best, hit) > 0.2);
    left = left.filter((hit) => !group.includes(hit));
    const average = (key: "x" | "y" | "size") =>
      group.reduce((sum, hit) => sum + hit[key], 0) / group.length;
    faces.push({
      x: average("x"),
      y: average("y"),
      size: average("size"),
      score: group.reduce((sum, hit) => sum + hit.score, 0),
    });
  }
  return faces.sort((a, b) => b.score - a.score);
}
