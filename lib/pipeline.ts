// Moves a submission from "files received" to "ready for a person to check".
import { isDeepStrictEqual } from "node:util";
import { addEvent, sha256 } from "./audit.ts";
import { whatChanged } from "./changed.ts";
import type { Db } from "./db.ts";
import { databaseGate } from "./dbgate.ts";
import { missingPages, type SourceDocument } from "./documents.ts";
import { guideInUse } from "./guide-in-use.ts";
import { buildGuide } from "./guide.ts";
import { plant } from "./planted.ts";
import { BusyError, geminiClient, type ModelClient } from "./gemini.ts";
import { checkSources, isVerified, READER_VERSION, readSubmission, toFacts, type Extraction } from "./reader.ts";
import { prepared, type Saved } from "./prepared.ts";
import { assess, type Facts } from "./rules.ts";
import { listSubmissions, loadDocuments, save, type AiRun, type Submission } from "./store.ts";
import { buildEvidence, checkBrief, templateBrief, writeBrief, WRITER_VERSION, type Brief } from "./writer.ts";

export type PipelineOptions = { client?: ModelClient; allowLive: boolean; fresh?: boolean };
export const readKey = (documents: SourceDocument[]) =>
  `${READER_VERSION}:${sha256(documents.map((d) => `${d.name}=${sha256(d.bytes)}`).sort().join("\n"))}`;
export const writeKey = (evidence: unknown) => `${WRITER_VERSION}:${sha256(JSON.stringify(evidence))}`;

export async function recall<T>(db: Db, key: string): Promise<Saved<T> | null> {
  const ready = prepared<T>(key);
  if (ready) return ready;
  const [row] = await db.query<{ value: string }>("select value from ai_cache where key = $1", [key]);
  return row ? JSON.parse(row.value) : null;
}
export async function remember(db: Db, key: string, saved: Saved<unknown>) {
  await db.query("insert into ai_cache (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value, created_at = now()", [key, JSON.stringify(saved)]);
}
const run = (version: string, s: Saved<unknown>, reused: boolean): AiRun => ({ version, model: s.model, at: s.at, reused });

/** Looks up a path such as "locations.0.yearBuilt". */
export const at = (x: unknown, path: string) => path.split(".").reduce<unknown>((node, k) => (node as Record<string, unknown> | null | undefined)?.[k], x) ?? null;

/** Puts a person's corrections on top of what the agent read. */
export function applyHuman(x: Extraction, human: Submission["data"]["human"]): Extraction {
  const copy = structuredClone(x);
  for (const [path, h] of Object.entries(human)) {
    if (h.kind !== "corrected") continue;
    const keys = path.split(".");
    const last = keys.pop()!;
    const parent = keys.reduce<Record<string, unknown> | undefined>((node, k) => node?.[k] as Record<string, unknown> | undefined, copy as unknown as Record<string, unknown>);
    if (parent) parent[last] = h.to;
  }
  if (human.industry?.kind === "corrected") copy.industryClass = "other";
  return copy;
}

const simple = (s: string) => s.toLowerCase().replace(/[.,]/g, "").replace(/\b(llc|inc|corp|co|lp|pc|ltd)\b/g, "").replace(/\s+/g, " ").trim();
export function findDuplicates(ref: string, facts: Facts, others: Submission[]) {
  return others.flatMap((o) => {
    const f = o.data.facts;
    if (o.ref === ref || !f) return [];
    const why = facts.taxId && facts.taxId === f.taxId ? "Same tax ID" : facts.businessName && f.businessName && simple(facts.businessName) === simple(f.businessName) ? "Same business name" : null;
    return why ? [{ ref: o.ref, name: f.businessName ?? "Unnamed", why }] : [];
  });
}

/** Recalculates everything the rules decide. No AI involved. */
export async function reassess(db: Db, s: Submission) {
  const x = applyHuman(s.data.extraction!, s.data.human);
  s.data.guide = await guideInUse(db, s.workspace);
  s.data.facts = toFacts(x, s.receivedDate, s.data.missingPages);
  s.data.assessment = assess(s.data.facts, buildGuide(s.data.guide));
  s.data.evidence = buildEvidence(s.data.facts, s.data.assessment, x.brokerComments.filter((c) => s.data.checks!.some((k) => k.verified && k.path === `brokerComments.${x.brokerComments.indexOf(c)}`)).map((c) => c.value));
  s.data.duplicates = findDuplicates(s.ref, s.data.facts, await listSubmissions(db, s.workspace));
}

/** Writes the brief, reusing a saved one if the evidence is the same. Falls back to a plain template so work can go on. */
export async function refreshBrief(db: Db, s: Submission, { client, allowLive, fresh }: PipelineOptions, budgetMs: number) {
  const { evidence, assessment, facts } = s.data;
  const key = writeKey(evidence);
  const old = fresh ? null : await recall<Brief>(db, key);
  let saved: Saved<Brief> | null = old;
  if (!saved && allowLive) {
    try {
      const result = await writeBrief(client ?? geminiClient(), evidence!, assessment!, { gate: databaseGate(db), budgetMs });
      saved = { value: result.value, model: result.model, at: new Date().toISOString() };
      await remember(db, key, saved);
    } catch (error) {
      console.error("Brief not written by a model:", error instanceof Error ? error.message : error);
    }
  }
  saved ??= { value: templateBrief(facts!, evidence!, assessment!), model: "none", at: new Date().toISOString() };
  s.data.brief = saved.value;
  s.data.briefProblems = checkBrief(saved.value, evidence!, assessment!);
  s.data.writeRun = run(WRITER_VERSION, saved, Boolean(old));
}

/** Runs the agents on a queued submission. Safe to call repeatedly: only one caller works on it at a time. */
export async function processSubmission(db: Db, s: Submission, given: PipelineOptions): Promise<"done" | "waiting" | "failed" | "not-allowed"> {
  if (s.status !== "queued") return "done";
  const options = { ...given, fresh: given.fresh || s.data.readFresh };
  const [lease] = await db.query("update submissions set lease_until = now() + interval '170 seconds' where id = $1 and status = 'queued' and (lease_until is null or lease_until < now()) and (retry_at is null or retry_at <= now()) returning id", [s.id]);
  if (!lease) return "waiting";
  const release = () => db.query("update submissions set lease_until = null where id = $1", [s.id]);
  try {
    const documents = await loadDocuments(db, s.id);
    const key = readKey(documents);
    const old = options.fresh ? null : await recall<Extraction>(db, key);
    let saved: Saved<Extraction>;
    if (old) saved = old;
    else if (!options.allowLive) return "not-allowed";
    else {
      const result = await readSubmission(options.client ?? geminiClient(), documents, { gate: databaseGate(db), budgetMs: 50_000 });
      saved = { value: result.value, model: result.model, at: new Date().toISOString() };
      await remember(db, key, saved);
    }
    const replied = Boolean(s.data.beforeReply);
    const test = plant(s.data.sampleId, saved.value);
    const read = test?.extraction ?? saved.value;
    if (test) s.data.planted = test.planted;
    s.data.extraction = read;
    s.data.missingPages = missingPages(documents);
    for (const q of s.data.questions ?? []) q.old = true; // Answered from files that may have changed since.
    s.data.checks = checkSources(read, documents).map(({ path, verified }) => ({ path, verified }));
    // Keep a person's earlier check only where the agent read the same value again.
    s.data.human = Object.fromEntries(Object.entries(s.data.human).filter(([path, h]) => isDeepStrictEqual(at(read, path), h.from)));
    delete s.data.tivConfirmed;
    delete s.data.error;
    delete s.data.readFresh;
    s.data.readRun = run(READER_VERSION, saved, Boolean(old));
    await reassess(db, s);
    if (s.data.beforeReply) {
      s.data.changes = whatChanged(s.data.beforeReply, { facts: s.data.facts!, assessment: s.data.assessment! });
      delete s.data.beforeReply;
    }
    await refreshBrief(db, s, options, 30_000);
    s.status = "review";
    s.retryAt = null;
    await db.tx(async (t) => {
      await save(t, s);
      const unverified = s.data.checks!.filter((c) => !c.verified).length;
      await addEvent(t, s.workspace, s.id, {
        actor: "Reading agent", role: "agent", type: "read",
        summary: `Read ${documents.length} files and found ${s.data.checks!.length} values${unverified ? `, ${unverified} without a matching source` : ", all matched to their source"}`,
        detail: { run: s.data.readRun, files: documents.map((d) => ({ name: d.name, sha256: sha256(d.bytes) })) },
      });
      if (replied) await addEvent(t, s.workspace, s.id, { actor: "Rules", role: "system", type: "reply-compared", summary: `The reply changed ${s.data.changes!.items.length} value${s.data.changes!.items.length === 1 ? "" : "s"}${s.data.changes!.items.some((x) => !x.asked) ? ", including some we did not ask about" : ""}`, detail: s.data.changes });
      const a = s.data.assessment!;
      await addEvent(t, s.workspace, s.id, { actor: "Rules", role: "system", type: "checked", summary: `Checked against guide ${a.guideVersion}: ${a.missing.length} missing, ${a.conflicts.length} conflicting, ${a.exceptions.length} guide exceptions`, detail: a });
    });
    return "done";
  } catch (error) {
    const busy = error instanceof BusyError;
    const message = error instanceof Error ? error.message : String(error);
    console.error(`${s.ref}: ${message}`);
    if (busy) {
      await db.query("update submissions set retry_at = $2 where id = $1", [s.id, new Date(error.retryAt)]);
      return "waiting";
    }
    s.status = "failed";
    s.data.error = "The files could not be read. Check that they open normally, then try again.";
    await save(db, s);
    await addEvent(db, s.workspace, s.id, { actor: "Reading agent", role: "agent", type: "failed", summary: "Could not read the files", detail: { message: message.slice(0, 300) } });
    return "failed";
  } finally {
    await release();
  }
}

/** Finds a typed value in the documents. A correction is only allowed if a document says it. */
export function findInDocuments(value: string | number | boolean, documents: SourceDocument[], preferFile?: string) {
  const ordered = [...documents].sort((a, b) => Number(b.name === preferFile) - Number(a.name === preferFile));
  for (const d of ordered) {
    if (d.kind === "email" && typeof value === "number") continue; // Figures must come from a document, not a note.
    for (const p of d.passages) {
      const candidates = typeof value === "number" ? (p.text.match(/\$?\d[\d,]*(?:\.\d+)?(?:\s*million)?/gi) ?? []) : typeof value === "boolean" ? [p.text] : [value];
      for (const quote of candidates) {
        const source = { file: d.name, ref: p.ref, quote };
        if (isVerified({ value, source }, documents)) return source;
      }
    }
  }
  return null;
}
