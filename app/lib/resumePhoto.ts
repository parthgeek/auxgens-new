import { strFromU8, unzipSync } from "fflate";
import sharp, { type Sharp } from "sharp";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";
import type { AcceptedFileKind } from "@/app/submit-requirement/requirementConfig";
import { findFaces } from "./faceDetector";

/** An image in the resume, with the size it is shown at on the page in points. */
type Candidate = { width: number; height: number; open: () => Promise<Sharp | null> };

type Matrix = [number, number, number, number, number, number];
type PdfImage = {
  width: number;
  height: number;
  data?: Uint8Array | Uint8ClampedArray;
};

const photoSize = 192;
/** Pages are searched at this width, which keeps a search well under a second. */
const searchWidth = 800;
/** Text and icons can look slightly like a face; real ones score far higher. */
const minimumFaceScore = 50;
const maxPixels = 40_000_000;
const maxEntryBytes = 20 * 1024 * 1024;
const emuPerPoint = 12_700;

/** Rules out icons, banners, page backgrounds and scanned pages. */
function isPhotoShaped({ width, height }: Candidate) {
  const ratio = width / height;
  return Math.min(width, height) >= 36 && Math.max(width, height) <= 300 && ratio >= 0.5 && ratio <= 1.8;
}

/** Logos and drawings use few tones; photographs use many. */
async function looksPhotographic(image: Sharp) {
  const { data, info } = await image
    .clone()
    .flatten({ background: "#fff" })
    .resize(96, 96, { fit: "cover" })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const tones = new Array<number>(64).fill(0);
  for (let index = 0; index < data.length; index += info.channels) tones[data[index] >> 2] += 1;
  const total = data.length / info.channels;
  const entropy = tones.reduce(
    (sum, count) => (count ? sum - (count / total) * Math.log2(count / total) : sum),
    0,
  );
  return entropy >= 3.8;
}

/** Scans and design-tool exports, where the whole page is one picture. */
function isPageSized({ width, height }: Candidate) {
  return Math.min(width, height) > 300;
}

/** Cuts the face out of a picture of the whole page, or returns null. */
async function cropFace(image: Sharp) {
  // Turned and flattened first, so positions match the final pixels.
  const { data: page, info } = await image
    .flatten({ background: "#fff" })
    .toColourspace("srgb")
    .png({ compressionLevel: 1 })
    .toBuffer({ resolveWithObject: true });
  const { data, info: small } = await sharp(page)
    .resize({ width: searchWidth, withoutEnlargement: true })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const pixels =
    small.channels === 1 ? data : data.filter((_, index) => index % small.channels === 0);
  const [face] = findFaces(
    { pixels, width: small.width, height: small.height },
    small.width * 0.05,
    small.width * 0.4,
  );
  if (!face || face.score < minimumFaceScore) return null;

  const scale = info.width / small.width;
  // Room for hair and chin, without reaching far past a small photo's edge.
  const side = Math.min(Math.round(face.size * scale * 1.5), info.width, info.height);
  const start = (centre: number, length: number) =>
    Math.max(0, Math.min(length - side, Math.round(centre * scale - side / 2)));
  return sharp(page).extract({
    left: start(face.x, info.width),
    top: start(face.y, info.height),
    width: side,
    height: side,
  });
}

function multiply(a: Matrix, b: Matrix): Matrix {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

function fromPdfImage(image: PdfImage | null) {
  if (!image?.data) return null;
  const { width, height, data } = image;
  const channels = data.length / (width * height);
  if (channels !== 1 && channels !== 3 && channels !== 4) return null;
  return sharp(Buffer.from(data.buffer, data.byteOffset, data.byteLength), {
    raw: { width, height, channels },
    limitInputPixels: maxPixels,
  });
}

/** Follows the first page's drawing commands to find each image and its size. */
async function pdfCandidates(content: Buffer) {
  const { OPS } = await getResolvedPDFJS();
  const pdf = await getDocumentProxy(new Uint8Array(content), { maxImageSize: maxPixels });
  const page = await pdf.getPage(1);
  const { fnArray, argsArray } = await page.getOperatorList();
  const candidates: Candidate[] = [];
  const stack: Matrix[] = [];
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];

  fnArray.forEach((operation: number, index: number) => {
    const args = argsArray[index];
    if (operation === OPS.save) stack.push(matrix);
    else if (operation === OPS.restore) matrix = stack.pop() ?? matrix;
    else if (operation === OPS.transform) matrix = multiply(matrix, args as Matrix);
    else if (operation === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args[0]) matrix = multiply(matrix, Array.from(args[0]) as Matrix);
    } else if (operation === OPS.paintFormXObjectEnd) matrix = stack.pop() ?? matrix;
    else if (operation === OPS.paintImageXObject || operation === OPS.paintInlineImageXObject) {
      const source = args[0] as string | PdfImage;
      candidates.push({
        width: Math.hypot(matrix[0], matrix[1]),
        height: Math.hypot(matrix[2], matrix[3]),
        open: async () => {
          if (typeof source !== "string") return fromPdfImage(source);
          const objects = source.startsWith("g_") ? page.commonObjs : page.objs;
          return fromPdfImage(
            await new Promise<PdfImage | null>((resolve) => objects.get(source, resolve)),
          );
        },
      });
    }
  });
  return { candidates, close: () => pdf.loadingTask.destroy() };
}

/** Reads pictures, and shapes filled with a picture, from the Word document. */
function docxCandidates(content: Buffer) {
  const files = unzipSync(new Uint8Array(content), {
    filter: ({ name, originalSize }) =>
      originalSize <= maxEntryBytes &&
      /^word\/(media\/.+\.(jpe?g|png|webp)|(document|header\d*)\.xml|_rels\/(document|header\d*)\.xml\.rels)$/i.test(name),
  });
  const candidates: Candidate[] = [];
  for (const name of Object.keys(files)) {
    const part = /^word\/((?:document|header\d*)\.xml)$/.exec(name)?.[1];
    const links = part && files[`word/_rels/${part}.rels`];
    if (!links) continue;
    const targets = new Map(
      [...strFromU8(links).matchAll(/<Relationship\b[^>]*>/g)].map(([tag]) => [
        /\bId="([^"]+)"/.exec(tag)?.[1],
        /\bTarget="([^"]+)"/.exec(tag)?.[1].replace(/^\/word\//, ""),
      ]),
    );
    for (const [shape] of strFromU8(files[name]).matchAll(
      /<(pic:pic|wps:spPr)\b[\s\S]*?<\/\1>/g,
    )) {
      const id = /\br:embed="([^"]+)"/.exec(shape)?.[1];
      const extent = /<a:ext cx="(\d+)" cy="(\d+)"/.exec(shape);
      const media = id && files[`word/${targets.get(id)}`];
      if (!media || !extent) continue;
      candidates.push({
        width: Number(extent[1]) / emuPerPoint,
        height: Number(extent[2]) / emuPerPoint,
        open: async () => sharp(media, { limitInputPixels: maxPixels }).rotate(),
      });
    }
  }
  return { candidates, close: async () => {} };
}

function toPhoto(image: Sharp) {
  return (
    image
      .flatten({ background: "#fff" })
      // Portraits keep the head, which sits near the top.
      .resize(photoSize, photoSize, { fit: "cover", position: "top" })
      .toColourspace("srgb")
      .jpeg({ quality: 82 })
      .toBuffer()
  );
}

/**
 * Finds the candidate's photo and returns it as a small square JPEG, or null
 * when there is none. Old .doc files are not searched.
 */
export async function extractResumePhoto(
  content: Buffer,
  kind: AcceptedFileKind,
): Promise<Buffer | null> {
  if (kind === "doc") return null;
  try {
    const { candidates, close } =
      kind === "pdf" ? await pdfCandidates(content) : docxCandidates(content);
    try {
      const largestFirst = candidates
        .filter(isPhotoShaped)
        .sort((a, b) => b.width * b.height - a.width * a.height)
        .slice(0, 8);
      for (const candidate of largestFirst) {
        const image = await candidate.open();
        if (!image || !(await looksPhotographic(image))) continue;
        return await toPhoto(image);
      }
      for (const candidate of candidates.filter(isPageSized).slice(0, 2)) {
        const image = await candidate.open();
        const face = image && (await cropFace(image));
        if (face) return await toPhoto(face);
      }
      return null;
    } finally {
      await close();
    }
  } catch (error) {
    // The photo is a nicety: a file that cannot be parsed simply has none.
    console.error("Could not look for a resume photo:", error);
    return null;
  }
}
