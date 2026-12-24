/*
 * How closely a redrawn figure follows the printed one (dev only, for
 * pnpm cke:verify). The redraw uses the app's colours, so colours are not
 * compared: both images are reduced to their edges (outlines, lines, glyph
 * contours) at the same size, and the score is the F1 of the two edge sets,
 * each allowed to sit a couple of pixels off. 1 is a perfect overlay; a figure
 * with a missing or misplaced line, label or point scores visibly lower.
 */
import { createRequire } from "node:module";

type SharpImage = {
  resize(width: number, height: number, options: { fit: "fill"; kernel?: string }): SharpImage;
  flatten(options: { background: string }): SharpImage;
  extract(region: { left: number; top: number; width: number; height: number }): SharpImage;
  greyscale(): SharpImage;
  raw(): SharpImage;
  toBuffer(options: { resolveWithObject: true }): Promise<{ data: Buffer; info: { width: number; height: number; channels: number } }>;
};
type Sharp = (input: string | Buffer, options?: { density?: number }) => SharpImage;
const sharp = createRequire(createRequire(import.meta.url).resolve("next/package.json"))("sharp") as Sharp;

// Calibrated on 2026-11-14: the pilot's approved redraws and the first E8 figures score 0.90–1.00;
// a wrong figure scores ≈ 0.18 and the right figure shifted by 10 pt ≈ 0.19.
const SIZE = 720;
const THRESHOLD = 100;
/** A redraw at or above this follows the print; below it, the task goes on the audit list. */
export const FIGURE_PASS = 0.85;

/** A boolean edge map: Sobel magnitude above a threshold. */
function edges(grey: Buffer, width: number, height: number) {
  const out = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const gx = -grey[i - width - 1] - 2 * grey[i - 1] - grey[i + width - 1] + grey[i - width + 1] + 2 * grey[i + 1] + grey[i + width + 1];
      const gy = -grey[i - width - 1] - 2 * grey[i - width] - grey[i - width + 1] + grey[i + width - 1] + 2 * grey[i + width] + grey[i + width + 1];
      if (Math.hypot(gx, gy) > THRESHOLD) out[i] = 1;
    }
  }
  return out;
}

function dilate(map: Uint8Array, width: number, height: number, radius: number) {
  const out = new Uint8Array(map.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!map[y * width + x]) continue;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const yy = y + dy;
          const xx = x + dx;
          if (yy >= 0 && yy < height && xx >= 0 && xx < width) out[yy * width + xx] = 1;
        }
      }
    }
  }
  return out;
}

async function edgeMap(image: SharpImage, width: number, height: number) {
  const { data } = await image.flatten({ background: "#ffffff" }).resize(width, height, { fit: "fill" }).greyscale().raw().toBuffer({ resolveWithObject: true });
  return edges(data, width, height);
}

/**
 * The score of a redrawn SVG against its crop on the page render.
 * `crop` is the region in pixels on `pagePng` (the 4× render).
 */
export async function figureScore(svg: string, pagePng: string, crop: { left: number; top: number; width: number; height: number }) {
  const width = SIZE;
  const height = Math.max(8, Math.round((SIZE * crop.height) / crop.width));
  const printed = await edgeMap(sharp(pagePng).extract(crop), width, height);
  const redrawn = await edgeMap(sharp(Buffer.from(svg), { density: 144 }), width, height);
  const printedNear = dilate(printed, width, height, 3);
  const redrawnNear = dilate(redrawn, width, height, 3);
  let printedHit = 0;
  let printedAll = 0;
  let redrawnHit = 0;
  let redrawnAll = 0;
  for (let i = 0; i < printed.length; i++) {
    if (printed[i]) {
      printedAll++;
      if (redrawnNear[i]) printedHit++;
    }
    if (redrawn[i]) {
      redrawnAll++;
      if (printedNear[i]) redrawnHit++;
    }
  }
  const recall = printedAll ? printedHit / printedAll : 1;
  const precision = redrawnAll ? redrawnHit / redrawnAll : 1;
  return { score: recall + precision ? (2 * recall * precision) / (recall + precision) : 0, recall, precision };
}
