// Reads the words on scanned pages and photos, here on our own server. The reading agent looks at the picture
// itself, so the two readings are independent, and a value only counts as matched when they agree.
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** Position and size are fractions of the page, so they fit it at any scale. */
export type Word = { text: string; x: number; y: number; w: number; h: number };
export type ScannedPage = { text: string; words: Word[] };

export const OCR_VERSION = "ocr-1";
export const MAX_SCANNED_PAGES = 8;
const modules = (...path: string[]) => join(process.cwd(), "node_modules", ...path);

const WIDTH = 2200;
/** Very noisy pages can take minutes. After this long the rest is left blank, and a person checks those values. */
const TIME_LIMIT_MS = 45_000;
type Picture = { png: Buffer; width: number; height: number };

export async function drawPages(bytes: Uint8Array, pages: number[]): Promise<Picture[]> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(modules("pdfjs-dist", "legacy", "build", "pdf.worker.mjs")).href;
  const task = pdfjs.getDocument({ data: bytes.slice(), wasmUrl: modules("pdfjs-dist", "wasm") + "/", verbosity: 0 });
  try {
    const doc = await task.promise;
    const out: Picture[] = [];
    for (const n of pages) {
      const page = await doc.getPage(n);
      const viewport = page.getViewport({ scale: Math.min(4, WIDTH / page.getViewport({ scale: 1 }).width) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvas: canvas as never, viewport }).promise;
      out.push({ png: canvas.toBuffer("image/png"), width: canvas.width, height: canvas.height });
    }
    return out;
  } finally {
    await task.destroy();
  }
}

type Grey = { data: Uint8ClampedArray; width: number; height: number };

/** Average of the square around each point, using running totals so the size of the square costs nothing. */
function average({ data, width, height }: Grey, reach: number): Uint8ClampedArray {
  const row = width + 1;
  const sums = new Float64Array(row * (height + 1));
  for (let y = 0; y < height; y++)
    for (let x = 0, run = 0; x < width; x++) sums[(y + 1) * row + x + 1] = sums[y * row + x + 1] + (run += data[y * width + x]);
  const out = new Uint8ClampedArray(data.length);
  for (let y = 0; y < height; y++) {
    const [y0, y1] = [Math.max(0, y - reach), Math.min(height, y + reach + 1)];
    for (let x = 0; x < width; x++) {
      const [x0, x1] = [Math.max(0, x - reach), Math.min(width, x + reach + 1)];
      out[y * width + x] = (sums[y1 * row + x1] - sums[y0 * row + x1] - sums[y1 * row + x0] + sums[y0 * row + x0]) / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/** The middle value of each 3 by 3 square, which removes specks but keeps edges. */
function removeSpecks({ data, width, height }: Grey): Uint8ClampedArray {
  const out = data.slice();
  const near = new Uint8Array(9);
  for (let y = 1; y < height - 1; y++)
    for (let x = 1; x < width - 1; x++) {
      for (let k = 0; k < 9; k++) near[k] = data[(y + Math.floor(k / 3) - 1) * width + x + (k % 3) - 1];
      near.sort();
      out[y * width + x] = near[4];
    }
  return out;
}

/** Removes grain and evens out the light, so faxes and dim photos can be read. */
async function clean(bytes: Uint8Array): Promise<Picture> {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const image = await loadImage(Buffer.from(bytes));
  const width = WIDTH;
  const height = Math.round((image.height * WIDTH) / image.width);
  if (height > WIDTH * 3) throw new Error("The picture is too long to read");
  const canvas = createCanvas(width, height);
  const c = canvas.getContext("2d");
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  c.drawImage(image, 0, 0, width, height);
  const pixels = c.getImageData(0, 0, width, height);
  const grey: Grey = { data: new Uint8ClampedArray(width * height), width, height };
  for (let i = 0; i < grey.data.length; i++) grey.data[i] = (pixels.data[i * 4] * 3 + pixels.data[i * 4 + 1] * 6 + pixels.data[i * 4 + 2]) / 10;
  grey.data = average(grey, 1);
  grey.data = removeSpecks(grey);
  grey.data = average(grey, 1);
  const light = average(grey, 40);
  for (let i = 0; i < grey.data.length; i++) pixels.data[i * 4] = pixels.data[i * 4 + 1] = pixels.data[i * 4 + 2] = Math.min(255, (255 * grey.data[i]) / Math.max(1, light[i]));
  c.putImageData(pixels, 0, 0);
  return { png: canvas.toBuffer("image/png"), width, height };
}

/** Reads a photo, or the given pages of a PDF. */
export async function recognise(kind: "pdf" | "image", bytes: Uint8Array, pages: number[]): Promise<ScannedPage[]> {
  const pictures = kind === "image" ? [bytes] : (await drawPages(bytes, pages)).map((p) => p.png);
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { langPath: modules("@tesseract.js-data", "eng", "4.0.0_best_int"), cacheMethod: "none" });
  const out: ScannedPage[] = pictures.map(() => ({ text: "", words: [] }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeUp = new Promise<"late">((resolve) => (timer = setTimeout(() => resolve("late"), TIME_LIMIT_MS)));
  try {
    for (const [n, picture] of pictures.entries()) {
      const upright = await clean(picture);
      let best: { page: ScannedPage; clear: number } | null = null;
      // Most pages are the right way up. If hardly any clear words come out, try the other ways round.
      for (const quarter of [0, 1, 3, 2] as const) {
        const { png, width, height } = await turned(upright, quarter);
        const result = await Promise.race([worker.recognize(png, { rotateAuto: true }, { blocks: true, text: true }), timeUp]);
        if (result === "late") break;
        const found = toPage(result.data, width, height, quarter);
        if (!best || found.clear > best.clear) best = found;
        if (best.clear >= CLEAR_WORDS) break;
      }
      if (!best) break;
      out[n] = best.page;
    }
    return out;
  } finally {
    clearTimeout(timer);
    await worker.terminate();
  }
}

/** A page read the right way up has at least this many clear words. */
const CLEAR_WORDS = 8;
type Reading = { text: string; rotateRadians?: number | null; blocks: { paragraphs: { lines: { words: { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }[] }[] }[] }[] | null };

/** Turns a picture clockwise by quarter turns. */
async function turned(p: Picture, quarter: 0 | 1 | 2 | 3): Promise<Picture> {
  if (!quarter) return p;
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const [width, height] = quarter === 2 ? [p.width, p.height] : [p.height, p.width];
  const canvas = createCanvas(width, height);
  const c = canvas.getContext("2d");
  c.translate(width / 2, height / 2);
  c.rotate((quarter * Math.PI) / 2);
  c.drawImage(await loadImage(p.png), -p.width / 2, -p.height / 2);
  return { png: canvas.toBuffer("image/png"), width, height };
}

/** Where a word is on the page as it was sent, before we turned it. */
function turnBack({ text, x, y, w, h }: Word, quarter: number): Word {
  if (quarter === 1) return { text, x: y, y: 1 - x - w, w: h, h: w };
  if (quarter === 2) return { text, x: 1 - x - w, y: 1 - y - h, w, h };
  if (quarter === 3) return { text, x: 1 - y - h, y: x, w: h, h: w };
  return { text, x, y, w, h };
}

function toPage(data: Reading, width: number, height: number, quarter: number): { page: ScannedPage; clear: number } {
  // Crooked pages are straightened before reading, so turn each position back to where it is on the original.
  const turn = data.rotateRadians ?? 0;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const words = (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words);
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  const page = {
    text: data.text,
    words: words.map(({ text, bbox: b }) => {
      const [dx, dy] = [(b.x0 + b.x1) / 2 - width / 2, (b.y0 + b.y1) / 2 - height / 2];
      const [w, h] = [b.x1 - b.x0, b.y1 - b.y0];
      const word = turnBack({ text, x: (dx * cos + dy * sin + width / 2 - w / 2) / width, y: (dy * cos - dx * sin + height / 2 - h / 2) / height, w: w / width, h: h / height }, quarter);
      return { text, x: round(word.x), y: round(word.y), w: round(word.w), h: round(word.h) };
    }),
  };
  return { page, clear: words.filter((w) => w.confidence > 75 && /[a-z]{3}/i.test(w.text)).length };
}
