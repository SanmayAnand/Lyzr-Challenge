// Runs the agents once on every ready-made sample and saves the results in samples/prepared.json,
// so visitors see them instantly and they never use the daily limit. Finished ones are skipped.
import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { sha256 } from "../lib/audit.ts";
import { missingPages, readDocument } from "../lib/documents.ts";
import { geminiClient } from "../lib/gemini.ts";
import { readKey, writeKey } from "../lib/pipeline.ts";
import { plant } from "../lib/planted.ts";
import { OCR_VERSION, type ScannedPage } from "../lib/ocr.ts";
import { memoryGate } from "../lib/quota.ts";
import { checkSources, READER_VERSION, readSubmission, toFacts, type Extraction } from "../lib/reader.ts";
import { assess } from "../lib/rules.ts";
import { buildEvidence, WRITER_VERSION, writeBrief } from "../lib/writer.ts";
import { samples } from "../samples/submissions.ts";
import { pool } from "./pool.ts";

const FILE = "samples/prepared.json";
const old: Record<string, { value: unknown; model: string; at: string }> = existsSync(FILE) ? JSON.parse(await readFile(FILE, "utf8")) : {};
const kept: typeof old = {};
// Saved after every sample, so stopping early loses nothing. Results from older agent versions are dropped.
const saveAll = () => {
  const current = Object.entries({ ...old, ...kept }).filter(([key]) => key.startsWith(`${READER_VERSION}:`) || key.startsWith(`${WRITER_VERSION}:`) || key.startsWith(`${OCR_VERSION}:`));
  return writeFile(FILE, JSON.stringify(Object.fromEntries(current), null, 1));
};
// Readings already made by the evaluation are used here too, so each file is only sent to the AI once.
const tested = new Map(await Promise.all((await readdir("results")).filter((n) => n.endsWith(".json")).map(async (n) => {
  const r = JSON.parse(await readFile(`results/${n}`, "utf8"));
  return [r.key as string, { value: r.extraction, model: r.model, at: new Date().toISOString() }] as const;
})));
const keepScan = async (bytes: Uint8Array, read: () => Promise<ScannedPage[]>) => {
  const key = `${OCR_VERSION}:${sha256(bytes)}`;
  kept[key] ??= old[key] ?? { value: await read(), model: "tesseract", at: new Date().toISOString() };
  return kept[key].value as ScannedPage[];
};
const client = geminiClient();
const gate = memoryGate();
const load = async (dir: string) => new Map(await Promise.all((await readdir(dir)).map(async (name) => [name, new Uint8Array(await readFile(`${dir}/${name}`))] as const)));

const jobs = (await Promise.all(samples.filter((s) => s.extra !== "live").map(async (s) => {
  const files = await load(`samples/files/${s.id}`);
  const first = { s, label: s.id, files, planted: false };
  if (s.planted) return [first, { s, label: `${s.id} with the planted mistake`, files, planted: true }];
  return s.reply ? [first, { s, label: `${s.id} after reply`, planted: false, files: new Map([...files, ...(await load(`samples/replies/${s.id}`))]) }] : [first];
}))).flat();

await pool(jobs, 3, async ({ s, label, files, planted }) => {
  try {
    const documents = await Promise.all([...files].map(([name, bytes]) => readDocument({ name, bytes }, keepScan)));
    documents.sort((a, b) => (a.name < b.name ? -1 : 1));
    const rk = readKey(documents);
    kept[rk] = old[rk] ?? tested.get(rk) ?? (await readSubmission(client, documents, { gate, budgetMs: 55_000 }).then((r) => ({ value: r.value, model: r.model, at: new Date().toISOString() })));
    const read = kept[rk].value as Extraction;
    const x = (planted && plant(s.id, read)?.extraction) || read;
    const checks = checkSources(x, documents);
    const facts = toFacts(x, s.facts.receivedDate, missingPages(documents));
    const a = assess(facts);
    const comments = x.brokerComments.filter((_, i) => checks.some((c) => c.verified && c.path === `brokerComments.${i}`)).map((c) => c.value);
    const evidence = buildEvidence(facts, a, comments);
    const wk = writeKey(evidence);
    let warnings = "saved earlier";
    if (old[wk]) kept[wk] = old[wk];
    else {
      const r = await writeBrief(client, evidence, a, { gate, budgetMs: 55_000 });
      kept[wk] = { value: r.value, model: r.model, at: new Date().toISOString() };
      warnings = r.problems.join(" | ") || "no warnings";
    }
    await saveAll();
    console.log(`${label}: ${a.recommendation}/${a.requiredRole}, ${checks.filter((c) => !c.verified).length} unverified, brief: ${warnings}`);
  } catch (error) {
    process.exitCode = 1;
    console.log(`${label}: failed, ${error instanceof Error ? error.message.slice(0, 200) : error}`);
  }
});
await saveAll();
