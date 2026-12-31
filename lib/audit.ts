// The audit record. Entries are only ever added, the database refuses changes, and each entry's
// fingerprint includes the one before it, so a gap or an edit can be detected.
import { createHash } from "node:crypto";
import type { Db } from "./db.ts";

export type EventBody = { at: string; actor: string; role: string; type: string; summary: string; detail?: unknown };
export type AuditEvent = EventBody & { id: number; hash: string };

export const sha256 = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const START = "start";

export async function addEvent(db: Db, workspace: string, submissionId: string | null, event: Omit<EventBody, "at">) {
  await db.tx(async (t) => {
    // One writer at a time per submission, so two entries cannot follow the same one.
    await t.query("select pg_advisory_xact_lock(hashtext($1))", [submissionId ?? workspace]);
    const [last] = await t.query<{ hash: string }>("select hash from events where workspace = $1 and submission_id is not distinct from $2 order by id desc limit 1", [workspace, submissionId]);
    const prev = last?.hash ?? START;
    const body = JSON.stringify({ at: new Date().toISOString(), ...event });
    await t.query("insert into events (workspace, submission_id, body, prev_hash, hash) values ($1, $2, $3, $4, $5)", [workspace, submissionId, body, prev, sha256(prev + body)]);
  });
}

export async function readEvents(db: Db, workspace: string, submissionId: string | null): Promise<{ events: AuditEvent[]; intact: boolean }> {
  const rows = await db.query<{ id: number; body: string; prev_hash: string; hash: string }>(
    "select id::int as id, body, prev_hash, hash from events where workspace = $1 and submission_id is not distinct from $2 order by id", [workspace, submissionId]);
  let prev = START;
  let intact = true;
  for (const r of rows) {
    if (r.prev_hash !== prev || r.hash !== sha256(prev + r.body)) intact = false;
    prev = r.hash;
  }
  return { events: rows.map((r) => ({ id: r.id, hash: r.hash, ...(JSON.parse(r.body) as EventBody) })), intact };
}
