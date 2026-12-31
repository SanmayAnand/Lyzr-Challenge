// Turns a submission's files into text with references, so each figure can be traced to a page or cell.
import ExcelJS from "exceljs";
import { extractText, getDocumentProxy } from "unpdf";

export type InputFile = { name: string; bytes: Uint8Array };
/** `ref` is "p1" for a PDF page, "Locations!H5" for a cell, or "body" for an email. */
export type Passage = { ref: string; text: string };
export type SourceDocument = { name: string; kind: "pdf" | "sheet" | "email"; passages: Passage[]; bytes: Uint8Array };

export async function readDocument({ name, bytes }: InputFile): Promise<SourceDocument> {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") {
    // unpdf takes over the buffer it is given, so pass a copy.
    const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false });
    return { name, kind: "pdf", bytes, passages: text.map((t, i) => ({ ref: `p${i + 1}`, text: t })) };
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
  throw new Error(`Unsupported file type: ${name}`);
}
