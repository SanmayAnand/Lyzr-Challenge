"use client";
import { useEffect, useRef, useState } from "react";
import type { Word } from "@/lib/ocr";
import type { DocView, Source } from "@/lib/view";

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");

type Mark = { left: number; top: number; width: number; height: number };

/** Finds the quoted text among the words recognised on a scan. */
function markWords(words: Word[], quote: string): Mark[] {
  const owner: number[] = [];
  let all = "";
  words.forEach((w, n) => [...squash(w.text)].forEach((ch) => { all += ch; owner.push(n); }));
  const start = quote ? all.indexOf(squash(quote)) : -1;
  if (start < 0) return [];
  return [...new Set(owner.slice(start, start + squash(quote).length))].map((n) => words[n]).map((w) => ({ left: w.x * 100 - 0.4, top: w.y * 100 - 0.4, width: w.w * 100 + 0.8, height: w.h * 100 + 0.8 }));
}

function Photo({ fileId, name, words, quote }: { fileId: string; name: string; words: Word[]; quote: string }) {
  return (
    <div className="pdf">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/files/${fileId}`} alt={`Photo: ${name}`} />
      {markWords(words, quote).map((m, i) => <span key={i} className="mark" style={{ left: `${m.left}%`, top: `${m.top}%`, width: `${m.width}%`, height: `${m.height}%` }} />)}
    </div>
  );
}

/** Draws a PDF page and marks the quoted text on it. */
function PdfPage({ fileId, page, quote, words }: { fileId: string; page: number; quote: string; words?: Word[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [error, setError] = useState(false);
  const firstMark = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const frame = holder.current?.parentElement;
    if (frame && firstMark.current) frame.scrollTo({ top: firstMark.current.offsetTop - frame.clientHeight / 2 });
  }, [marks]);
  useEffect(() => {
    let stopped = false;
    let close = () => {};
    setMarks([]);
    setError(false);
    (async () => {
      const pdfjs = await import("pdfjs-dist");
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ url: `/api/files/${fileId}`, wasmUrl: "/pdf-wasm/" });
      close = () => void task.destroy();
      const doc = await task.promise;
      const p = await doc.getPage(Math.min(page, doc.numPages));
      if (stopped || !canvas.current || !holder.current) return;
      const scale = holder.current.clientWidth / p.getViewport({ scale: 1 }).width;
      const viewport = p.getViewport({ scale });
      const sharp = window.devicePixelRatio || 1;
      canvas.current.width = viewport.width * sharp;
      canvas.current.height = viewport.height * sharp;
      await p.render({ canvas: canvas.current, viewport: p.getViewport({ scale: scale * sharp }) }).promise;
      if (words) {
        if (!stopped) setMarks(markWords(words, quote));
        return;
      }
      const items = (await p.getTextContent()).items.flatMap((i) => ("str" in i ? [i] : []));
      // Join the page's text without spaces, remembering which piece each character came from.
      const owner: [number, number][] = [];
      let all = "";
      items.forEach((item, n) => [...item.str].forEach((ch, at) => { if (ch.trim()) { all += ch.toLowerCase(); owner.push([n, at]); } }));
      const start = quote ? all.indexOf(squash(quote)) : -1;
      if (stopped || start < 0) return;
      const spans = new Map<number, [number, number]>();
      for (const [n, at] of owner.slice(start, start + squash(quote).length)) spans.set(n, [Math.min(spans.get(n)?.[0] ?? at, at), at + 1]);
      setMarks([...spans].map(([n, [from, to]]) => {
        const item = items[n];
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        const each = (item.width * scale) / item.str.length;
        const height = item.height * scale * 1.35;
        return { left: ((x + each * from - 3) / viewport.width) * 100, top: ((y - height * 0.82) / viewport.height) * 100, width: ((each * (to - from) + 6) / viewport.width) * 100, height: (height / viewport.height) * 100 };
      }));
    })().catch((e) => { if (!stopped) { console.error(e); setError(true); } });
    return () => { stopped = true; close(); };
  }, [fileId, page, quote, words]);
  return (
    <div className="pdf" ref={holder}>
      <canvas ref={canvas} />
      {marks.map((m, i) => <span key={i} ref={i === 0 ? firstMark : undefined} className="mark" style={{ left: `${m.left}%`, top: `${m.top}%`, width: `${m.width}%`, height: `${m.height}%` }} />)}
      {error && <p className="error">This PDF could not be shown. <a href={`/api/files/${fileId}`}>Open the file</a></p>}
    </div>
  );
}

const colNumber = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function Sheet({ passages, target }: { passages: DocView["passages"]; target: string }) {
  const marked = useRef<HTMLTableCellElement>(null);
  useEffect(() => marked.current?.scrollIntoView({ block: "nearest", inline: "center" }), [target]);
  const sheet = target.includes("!") ? target.split("!")[0] : passages[0]?.ref.split("!")[0];
  const cells = passages.filter((p) => p.ref.startsWith(`${sheet}!`)).map((p) => {
    const [, col, row] = p.ref.split("!")[1].match(/([A-Z]+)(\d+)/)!;
    return { ref: p.ref, text: p.text, col: colNumber(col), row: Number(row) };
  });
  const width = Math.max(...cells.map((c) => c.col));
  return (
    <div className="sheet" tabIndex={0} role="region" aria-label="Spreadsheet">
      <p className="hint">Sheet: {sheet}</p>
      <table>
        <tbody>
          {[...new Set(cells.map((c) => c.row))].map((row) => {
            const inRow = cells.filter((c) => c.row === row);
            const only = inRow.length === 1 ? inRow[0] : null;
            return (
              <tr key={row}>
                <th scope="row">{row}</th>
                {only && only.col === 1 ? <td colSpan={width} ref={only.ref === target ? marked : undefined} className={only.ref === target ? "hit" : ""}>{only.text}</td> :
                  Array.from({ length: width }, (_, i) => {
                    const c = inRow.find((x) => x.col === i + 1);
                    const hit = c?.ref === target;
                    return <td key={i} ref={hit ? marked : undefined} className={hit ? "hit" : ""}>{c ? (/^\d{4,}$/.test(c.text) && Number(c.text) > 9999 ? Number(c.text).toLocaleString("en-US") : c.text) : ""}</td>;
                  })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Email({ text, quote }: { text: string; quote: string }) {
  const at = quote ? text.indexOf(quote) : -1;
  return <pre className="email">{at < 0 ? text : <>{text.slice(0, at)}<mark>{quote}</mark>{text.slice(at + quote.length)}</>}</pre>;
}

export function SourceViewer({ docs, source, onOpen }: { docs: DocView[]; source: Source | null; onOpen: (s: Source) => void }) {
  const current = docs.find((d) => d.name === source?.file) ?? docs[0];
  if (!current) return <p className="hint">There are no files.</p>;
  const mine = source?.file === current.name ? source : null;
  const words = current.passages.find((p) => p.ref === (mine?.ref || "p1"))?.words;
  return (
    <div className="viewer">
      <div className="tabs" role="group" aria-label="Files">
        {docs.map((d) => <button key={d.fileId} type="button" aria-pressed={d === current} onClick={() => onOpen({ file: d.name, ref: "", quote: "" })}>{d.name}</button>)}
      </div>
      <div className="doc" tabIndex={0} role="region" aria-label="Original file">
        {current.kind === "pdf" && <PdfPage fileId={current.fileId} page={Number(mine?.ref.slice(1)) || 1} quote={mine?.quote ?? ""} words={words} />}
        {current.kind === "image" && <Photo fileId={current.fileId} name={current.name} words={words ?? []} quote={mine?.quote ?? ""} />}
        {current.kind === "sheet" && <Sheet passages={current.passages} target={mine?.ref ?? ""} />}
        {current.kind === "email" && <Email text={current.passages[0]?.text ?? ""} quote={mine?.quote ?? ""} />}
      </div>
      <p className="hint"><a href={`/api/files/${current.fileId}`} target="_blank" rel="noreferrer">Open the original file</a></p>
    </div>
  );
}
