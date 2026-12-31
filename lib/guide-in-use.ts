// Which guide applies now. The first one is in the code; later ones are approved on screen and kept in the audit record.
import type { EventBody } from "./audit.ts";
import type { Db } from "./db.ts";
import { firstGuide, type GuideInUse } from "./guide.ts";

export type ApprovedGuide = GuideInUse & { note: string; changes: string[]; by: string; at: string };

export async function approvedGuides(db: Db, workspace: string): Promise<ApprovedGuide[]> {
  const rows = await db.query<{ body: string }>("select body from events where workspace = $1 and submission_id is null order by id", [workspace]);
  return rows.map((r) => JSON.parse(r.body) as EventBody).filter((e) => e.type === "guide-approved")
    .map((e) => ({ ...(e.detail as GuideInUse & { note: string; changes: string[] }), by: e.actor, at: e.at }));
}

export async function guideInUse(db: Db, workspace: string): Promise<GuideInUse> {
  const last = (await approvedGuides(db, workspace)).at(-1);
  return last ? { version: last.version, settings: last.settings } : firstGuide;
}
