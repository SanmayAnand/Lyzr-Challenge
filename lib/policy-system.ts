// Stand-in for Tarnfield's policy system. The client said its API can create and read records, so that is all this does.
import { randomUUID } from "node:crypto";
import type { Db } from "./db.ts";

export type PolicyRecord = { id: string; submissionRef: string; createdAt: string; record: Record<string, unknown> };
type Row = { id: string; submission_ref: string; record: string; created_at: Date };
const fromRow = (r: Row): PolicyRecord => ({ id: r.id, submissionRef: r.submission_ref, createdAt: new Date(r.created_at).toISOString(), record: JSON.parse(r.record) });

export async function createRecord(db: Db, workspace: string, submissionRef: string, record: Record<string, unknown>) {
  const id = `PS-${randomUUID().slice(0, 8).toUpperCase()}`;
  await db.query("insert into policy_records (id, workspace, submission_ref, record) values ($1, $2, $3, $4)", [id, workspace, submissionRef, JSON.stringify(record)]);
  return id;
}
export async function readRecords(db: Db, workspace: string) {
  return (await db.query<Row>("select * from policy_records where workspace = $1 order by created_at", [workspace])).map(fromRow);
}
