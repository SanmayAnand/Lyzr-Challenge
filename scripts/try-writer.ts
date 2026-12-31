// Writes briefs from the known facts. Usage: npm run brief -- TF-1004
import { mkdir, writeFile } from "node:fs/promises";
import { geminiClient } from "../lib/gemini.ts";
import { memoryGate } from "../lib/quota.ts";
import { assess } from "../lib/rules.ts";
import { buildEvidence, writeBrief, WRITER_VERSION } from "../lib/writer.ts";
import { pool } from "./pool.ts";
import { samples } from "../samples/submissions.ts";

const wanted = process.argv.slice(2);
const client = geminiClient();
const gate = memoryGate();
await mkdir("results", { recursive: true });
const chosen = samples.filter((x) => !wanted.length || wanted.includes(x.id));
await pool(chosen, 3, async (s) => {
  const lines: string[] = [];
  try {
  const { value, model, skipped, problems } = await writeBrief(client, buildEvidence(s.facts, assess(s.facts), [s.note]), assess(s.facts), { gate });
  lines.push(`\n=== ${s.id} ${s.title} | ${model}${skipped.length ? ` (after ${skipped.map((x) => x.model).join(", ")})` : ""}`);
  lines.push(value.summary);
  for (const p of value.points) lines.push(`- ${p.text} [${p.evidence.join(", ")}]`);
  if (value.brokerEmail) lines.push(`EMAIL: ${value.brokerEmail.subject}\n${value.brokerEmail.body}`);
  lines.push(problems.length ? `PROBLEMS: ${problems.join(" | ")}` : "Checks passed");
  await writeFile(`results/${s.id}.brief.json`, JSON.stringify({ writerVersion: WRITER_VERSION, model, skipped, brief: value, problems }, null, 2));
  } catch (error) {
    process.exitCode = 1;
    lines.push(`\n=== ${s.id} failed: ${error instanceof Error ? error.message : error}`);
  }
  console.log(lines.join("\n"));
});
