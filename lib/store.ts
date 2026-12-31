// Submissions as stored, plus loading and saving them.
import { randomUUID } from "node:crypto";
import { sha256 } from "./audit.ts";
import type { Db } from "./db.ts";
import { readDocument, type InputFile, type SourceDocument } from "./documents.ts";
import type { Changes } from "./changed.ts";
import { OCR_VERSION, type ScannedPage } from "./ocr.ts";
import { prepared } from "./prepared.ts";
import type { GuideInUse } from "./guide.ts";
import type { Cited, Extraction } from "./reader.ts";
import type { Assessment, Facts } from "./rules.ts";
import type { Brief, Evidence } from "./writer.ts";

export type Status = "queued" | "failed" | "review" | "waiting" | "ready" | "quoted" | "declined" | "tested";
export const statusNames: Record<Status, string> = {
  queued: "Being read", failed: "Could not be read", review: "To check", waiting: "Waiting for broker",
  ready: "Ready for decision", quoted: "Quoted", declined: "Declined", tested: "Test file",
};

export type Check = { path: string; verified: boolean };
/** A person's correction or confirmation of one extracted value. */
export type HumanCheck = { kind: "corrected" | "confirmed"; by: string; at: string; note: string; from: unknown; to: unknown };
export type AiRun = { version: string; model: string; reused: boolean; at: string };
export type Decision = {
  action: "quote" | "decline" | "refer"; reason: string; note: string; override: string | null;
  by: string; role: string; at: string; referredTo: string | null;
};
export type Message = { by: string; at: string; subject: string; body: string };
export type Question = { question: string; answer: string; sources: { file: string; ref: string; quote: string }[]; warnings: string[]; by: string; at: string; model: string; old?: boolean };
export type SubmissionData = {
  title: string;
  broker: { firm: string; contact: string; email: string };
  sampleId: string | null;
  error?: string;
  /** Someone asked for a new reading, so saved results are not reused. */
  readFresh?: boolean;
  extraction?: Extraction;
  missingPages?: string[];
  guide?: GuideInUse;
  /** A mistake put there on purpose. Never sent to the screen until the test is over. */
  planted?: { path: string; truth: Cited; shown: Cited };
  testResult?: { caught: boolean; by: string; at: string };
  questions?: Question[];
  checks?: Check[];
  human: Record<string, HumanCheck>;
  facts?: Facts;
  assessment?: Assessment;
  evidence?: Evidence[];
  brief?: Brief;
  briefProblems?: string[];
  readRun?: AiRun;
  writeRun?: AiRun;
  duplicates: { ref: string; name: string; why: string }[];
  duplicateChecked?: { by: string; at: string; note: string };
  tivConfirmed?: { by: string; at: string; value: number };
  requestSent?: Message;
  reminders?: Message[];
  /** What we knew when the broker replied, kept until the reply has been read. */
  beforeReply?: { facts: Facts; assessment: Assessment };
  changes?: Changes;
  policyRecord?: string;
  assigneeId?: string;
  decisions: Decision[];
  firstResponseAt?: string;
};
export type Submission = { id: string; workspace: string; ref: string; status: Status; receivedDate: string; createdAt: Date; retryAt: Date | null; rev: number; data: SubmissionData };
export type FileRow = { id: string; name: string; sha: string; active: boolean; addedAt: Date };

type Row = { id: string; workspace: string; ref: string; status: Status; received_date: string; created_at: Date; retry_at: Date | null; rev: number; data: string };
const fromRow = (r: Row): Submission => ({
  id: r.id, workspace: r.workspace, ref: r.ref, status: r.status, receivedDate: r.received_date,
  createdAt: new Date(r.created_at), retryAt: r.retry_at && new Date(r.retry_at), rev: r.rev, data: JSON.parse(r.data),
});

export async function listSubmissions(db: Db, workspace: string) {
  return (await db.query<Row>("select * from submissions where workspace = $1 order by received_date, ref", [workspace])).map(fromRow);
}
export async function getSubmission(db: Db, workspace: string, ref: string) {
  const [row] = await db.query<Row>("select * from submissions where workspace = $1 and ref = $2", [workspace, ref]);
  return row ? fromRow(row) : null;
}

/** Refuses to save over someone else's change. */
export async function save(db: Db, s: Submission) {
  const rows = await db.query<{ rev: number }>(
    "update submissions set status = $3, data = $4, rev = rev + 1, retry_at = $5 where id = $1 and rev = $2 returning rev",
    [s.id, s.rev, s.status, JSON.stringify(s.data), s.retryAt]);
  if (!rows.length) throw new UserError("Someone else changed this submission. Reload the page and try again.");
  s.rev = rows[0].rev;
}

export async function insertSubmission(db: Db, workspace: string, ref: string, receivedDate: string, data: SubmissionData, files: InputFile[]) {
  const id = randomUUID();
  await db.tx(async (t) => {
    await t.query("insert into submissions (id, workspace, ref, status, received_date, data) values ($1, $2, $3, 'queued', $4, $5)", [id, workspace, ref, receivedDate, JSON.stringify(data)]);
    for (const f of files) await addFile(t, id, f);
  });
  return id;
}

/** A new file with the same name replaces the old one, which stays in the record. */
export async function addFile(db: Db, submissionId: string, file: InputFile, replacesId?: string) {
  const sha = sha256(file.bytes);
  await db.query("insert into blobs (sha, bytes) values ($1, $2) on conflict do nothing", [sha, Buffer.from(file.bytes)]);
  await db.query("update submission_files set active = false where submission_id = $1 and active and (name = $2 or id = $3)", [submissionId, file.name, replacesId ?? ""]);
  await db.query("insert into submission_files (id, submission_id, name, sha) values ($1, $2, $3, $4)", [randomUUID(), submissionId, file.name, sha]);
}

export async function listFiles(db: Db, submissionId: string): Promise<FileRow[]> {
  const rows = await db.query<{ id: string; name: string; sha: string; active: boolean; added_at: Date }>("select id, name, sha, active, added_at from submission_files where submission_id = $1 order by added_at, name", [submissionId]);
  return rows.map((r) => ({ id: r.id, name: r.name, sha: r.sha, active: r.active, addedAt: new Date(r.added_at) }));
}
export async function fileBytes(db: Db, workspace: string, fileId: string) {
  const [row] = await db.query<{ name: string; bytes: Uint8Array }>(
    "select f.name, b.bytes from submission_files f join blobs b on b.sha = f.sha join submissions s on s.id = f.submission_id where f.id = $1 and s.workspace = $2", [fileId, workspace]);
  return row ? { name: row.name, bytes: new Uint8Array(row.bytes) } : null;
}
/** Text recognition takes seconds, so its result is kept with the other saved results. */
const keepScan = (db: Db) => async (bytes: Uint8Array, read: () => Promise<ScannedPage[]>) => {
  const key = `${OCR_VERSION}:${sha256(bytes)}`;
  const ready = prepared<ScannedPage[]>(key);
  if (ready) return ready.value;
  const [row] = await db.query<{ value: string }>("select value from ai_cache where key = $1", [key]);
  if (row) return JSON.parse(row.value) as ScannedPage[];
  const pages = await read();
  await db.query("insert into ai_cache (key, value) values ($1, $2) on conflict do nothing", [key, JSON.stringify(pages)]);
  return pages;
};
export async function loadDocuments(db: Db, submissionId: string): Promise<(SourceDocument & { fileId: string })[]> {
  const rows = await db.query<{ id: string; name: string; bytes: Uint8Array }>("select f.id, f.name, b.bytes from submission_files f join blobs b on b.sha = f.sha where f.submission_id = $1 and f.active order by f.name", [submissionId]);
  const out = [];
  // One at a time, because drawing several scans at once uses a lot of memory.
  for (const r of rows) out.push({ ...(await readDocument({ name: r.name, bytes: new Uint8Array(r.bytes) }, keepScan(db))), fileId: r.id });
  return out;
}

/** A message that is safe and useful to show on screen. */
export class UserError extends Error {}
