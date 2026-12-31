// Compares the reading agent with the known facts. Usage: npm run evaluate -- TF-1001 TF-1004
// A finished reading of the same files is reused, so only the checks run again. Add --fresh to ask the AI again.
// Set GEMINI_READ_MODELS to a single model to test that model alone.
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { missingPages, readDocument } from "../lib/documents.ts";
import { geminiClient } from "../lib/gemini.ts";
import { readKey } from "../lib/pipeline.ts";
import { checkSources, READER_VERSION, readSubmission, toFacts, type Extraction } from "../lib/reader.ts";
import { memoryGate } from "../lib/quota.ts";
import { assess } from "../lib/rules.ts";
import { pool } from "./pool.ts";
import { samples } from "../samples/submissions.ts";

const wanted = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const fresh = process.argv.includes("--fresh");
const chosen = wanted.length ? samples.filter((s) => wanted.includes(s.id)) : samples;
const client = geminiClient();
const gate = memoryGate();
await mkdir("results", { recursive: true });

/** Flattens facts to path/value pairs so each field is scored on its own. */
function flatten(node: unknown, path = "", out = new Map<string, unknown>()) {
  if (node !== null && typeof node === "object" && Object.keys(node).length)
    for (const [k, v] of Object.entries(node)) flatten(v, path ? `${path}.${k}` : k, out);
  else out.set(path, typeof node === "string" ? node.toLowerCase() : node);
  return out;
}

let failed = 0;
await pool(chosen, 5, async (s) => {
  const lines: string[] = [];
  try {
    const dir = `samples/files/${s.id}`;
    const documents = await Promise.all((await readdir(dir)).map(async (name) => readDocument({ name, bytes: new Uint8Array(await readFile(`${dir}/${name}`)) })));
    const started = Date.now();
    const key = readKey(documents);
    const file = (await readdir("results")).find((n) => n.startsWith(`${s.id}.`));
    const old = file && !fresh ? JSON.parse(await readFile(`results/${file}`, "utf8")) : null;
    const { value, model, skipped } = old?.key === key ? { value: old.extraction as Extraction, model: old.model as string, skipped: old.skipped } : await readSubmission(client, documents, { gate });
    const facts = toFacts(value, s.facts.receivedDate, missingPages(documents));
    const expected = flatten(s.facts);
    const actual = flatten(facts);
    const wrong = [...new Set([...expected.keys(), ...actual.keys()])].filter((k) => !isDeepStrictEqual(expected.get(k), actual.get(k)));
    const unverified = checkSources(value, documents).filter((r) => !r.verified);
    const recommendation = assess(facts).recommendation;
    if (wrong.length || recommendation !== s.expected.recommendation) failed++;
    lines.push(`${s.id} ${model} ${((Date.now() - started) / 1000).toFixed(1)}s: ${expected.size - wrong.length}/${expected.size} fields right, ${unverified.length} unverified, ${recommendation} (expected ${s.expected.recommendation})`);
    for (const c of value.brokerComments) lines.push(`  broker: ${c.value}`);
    for (const k of wrong) lines.push(`  wrong ${k}: got ${JSON.stringify(actual.get(k))}, expected ${JSON.stringify(expected.get(k))}`);
    for (const r of unverified) lines.push(`  unverified ${r.path}: ${JSON.stringify(r.item)}`);
    await writeFile(`results/${s.id}.${model}.json`, JSON.stringify({ readerVersion: READER_VERSION, key, model, total: expected.size, skipped, extraction: value, wrong, unverified: unverified.map((r) => r.path) }, null, 2));
  } catch (error) {
    failed++;
    lines.push(`${s.id} failed: ${error instanceof Error ? error.message : error}`);
  }
  console.log(lines.join("\n"));
});
console.log(`${chosen.length - failed} of ${chosen.length} submissions read correctly`);
process.exitCode = failed ? 1 : 0;
