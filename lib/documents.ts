// Turns a submission's files into text with references, so each figure can be traced to a page or cell.
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";
import { MAX_SCANNED_PAGES, recognise, type ScannedPage, type Word } from "./ocr.ts";

export type InputFile = { name: string; bytes: Uint8Array };
/** `ref` is "p1" for a PDF page, "Locations!H5" for a cell, or "body" for an email. */
/** `words` are set on scanned pages, which have no text of their own. */
export type Passage = { ref: string; text: string; words?: Word[] };
export type SourceDocument = { name: string; kind: "pdf" | "sheet" | "email" | "image"; passages: Passage[]; bytes: Uint8Array };

/** Lets the caller keep recognised text, so each scan is only read once. */
export type ScanStore = (bytes: Uint8Array, read: () => Promise<ScannedPage[]>) => Promise<ScannedPage[]>;

export async function readDocument({ name, bytes }: InputFile, keep: ScanStore = (_, read) => read()): Promise<SourceDocument> {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") {
    // unpdf takes over the buffer it is given, so pass a copy.
    const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false });
const passages: Passage[] = text.map((t, i) => ({ ref: `p${i + 1}`, text: t }));
    const scanned = passages.flatMap((p, i) => (p.text.replace(/\s/g, "").length < 20 ? [i] : [])).slice(0, MAX_SCANNED_PAGES);
    if (scanned.length) {
      const pages = await keep(bytes, () => recognise("pdf", bytes, scanned.map((i) => i + 1)));
      scanned.forEach((i, n) => (passages[i] = { ref: passages[i].ref, ...pages[n] }));
    }
    return { name, kind: "pdf", bytes, passages };
  }
  if (ext === "xlsx") {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes.slice().buffer as ArrayBuffer);
    const passages: Passage[] = [];
    wb.eachSheet((ws) =>
      ws.eachRow((row) =>
        row.eachCell((cell) => {
          const text = String(cell.result ?? cell.text ?? "").trim();
          if (text) passages.push({ ref: `${ws.name}!${cell.address}`, text });
        }),
      ),
    );
    return { name, kind: "sheet", bytes, passages };
  }
  if (ext === "txt") return { name, kind: "email", bytes, passages: [{ ref: "body", text: new TextDecoder().decode(bytes) }] };
  if (ext === "jpg" || ext === "jpeg" || ext === "png") {
    const [page] = await keep(bytes, () => recognise("image", bytes, [1]));
    return { name, kind: "image", bytes, passages: [{ ref: "p1", ...page }] };
  }
  throw new Error(`Unsupported file type: ${name}`);
}

/** Finds gaps in page numbers such as "Page 1 of 3", but only where every page has one, so a poor scan raises no false alarm. */
export function missingPages(documents: SourceDocument[]): string[] {
  return documents.filter((d) => d.kind === "pdf").flatMap((d) => {
    const numbers = d.passages.map((p) => p.text.match(/\bpage\s+(\d{1,2})\s+of\s+(\d{1,2})\b/i));
    const total = Number(numbers[0]?.[2]);
    if (!numbers.every((m) => m && Number(m[2]) === total) || d.passages.length >= total) return [];
    const seen = new Set(numbers.map((m) => Number(m![1])));
    return Array.from({ length: total }, (_, i) => i + 1).filter((n) => !seen.has(n)).map((n) => `Page ${n} of ${total} of ${d.name}`);
  });
}

export const isScanned = (d: SourceDocument) => d.passages.some((p) => p.words);
