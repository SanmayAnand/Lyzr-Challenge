// Figures for the Performance page and the list of corrections. Everything is counted from this visitor's own records.
import type { Db } from "./db.ts";
import type { EventBody } from "./audit.ts";
import { personById } from "./people.ts";
import { waited } from "./priority.ts";
import { reminderDue } from "./reminders.ts";
import type { Submission } from "./store.ts";

/** From the client: 1,200 submissions a month, about 45 minutes each, 3 working days to a first response. */
export const today = { perMonth: 1200, minutesEach: 45, firstResponseDays: 3, assistants: 9 };

const median = (list: number[]) => {
  const s = [...list].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.ceil((s.length - 1) / 2)]) / 2 : null;
};
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export type HoldUp = { why: string; refs: { ref: string; name: string }[]; value: number; oldest: number };

/** How test files went: were the planted mistakes noticed? */
export function testFiles(all: Submission[]) {
  const done = all.filter((s) => s.status === "tested");
  return { open: all.filter((s) => s.data.planted && s.status !== "tested").length, done: done.map((s) => ({ ref: s.ref, name: s.data.facts?.businessName ?? s.data.title, ...s.data.testResult! })) };
}

export function performance(everything: Submission[], now = new Date()) {
  const all = everything.filter((s) => s.status !== "tested");
  const answered = all.filter((s) => s.data.firstResponseAt);
  // Measured from when a file reached the product, because the samples carry fixed dates.
  const waits = answered.map((s) => +new Date(s.data.firstResponseAt!) - +s.createdAt);
  const held = new Map<string, HoldUp>();
  const hold = (why: string, s: Submission) => {
    const h = held.get(why) ?? { why, refs: [], value: 0, oldest: 0 };
    h.refs.push({ ref: s.ref, name: s.data.facts?.businessName ?? s.data.title });
    h.value += s.data.assessment?.tiv ?? s.data.assessment?.scheduleTiv ?? 0;
    h.oldest = Math.max(h.oldest, waited(s, now));
    held.set(why, h);
  };
  for (const s of all) {
    const a = s.data.assessment;
    if (s.status === "queued") hold("Waiting to be read", s);
    else if (s.status === "failed") hold("Files could not be read", s);
    else if (s.status === "waiting") hold(reminderDue(s.data, now).due ? "Broker has not replied, reminder due" : "Waiting for a broker's reply", s);
    else if (s.status === "ready") hold(`Waiting for ${personById(s.data.assigneeId)?.name ?? "an underwriter"} to decide`, s);
    else if (s.status === "review" && a) {
      // One reason per file, the most serious first, so the counts add up.
      if (a.conflicts.length) hold("Insured values disagree", s);
      else if (a.missing.some((m) => m.rule.startsWith("M-CLAIM"))) hold("Claims history missing or too old", s);
      else if (a.missing.length) hold("Building or business details missing", s);
      else if (s.data.duplicates.length && !s.data.duplicateChecked) hold("Possible duplicate to check", s);
      else hold("Complete, waiting for an assistant's check", s);
    }
  }
  const decisions = all.flatMap((s) => s.data.decisions);
  return {
    total: all.length,
    answered: answered.length,
    sameDay: answered.filter((s) => etDay(new Date(s.data.firstResponseAt!)) === etDay(s.createdAt)).length,
    medianMs: median(waits),
    held: [...held.values()].sort((a, b) => b.refs.length - a.refs.length),
    decided: { quote: decisions.filter((d) => d.action === "quote").length, decline: decisions.filter((d) => d.action === "decline").length, refer: decisions.filter((d) => d.action === "refer").length, against: decisions.filter((d) => d.override).length },
  };
}

const names: Record<string, string> = {
  businessName: "Business name", taxId: "Tax ID", industry: "Industry", startDate: "Start date", statedTiv: "Insured value on the application", scheduleUnit: "Schedule in thousands", "claims.asOf": "Claims history date",
  "claims.losses.date": "Claim date", "claims.losses.amount": "Claim amount", "locations.address": "Address", "locations.state": "State", "locations.construction": "Construction", "locations.yearBuilt": "Year built",
  "locations.areaSqFt": "Square feet", "locations.sprinklered": "Sprinklers", "locations.buildingValue": "Building value", "locations.contentsValue": "Contents value", "locations.incomeValue": "Business income value",
};
export type FieldChecks = { field: string; corrected: number; confirmed: number; latest: { ref: string; by: string; text: string } };

/** Which values people had to fix or confirm. Taken from the audit record, so nothing drops out when a file is read again. */
export async function fieldChecks(db: Db, workspace: string): Promise<FieldChecks[]> {
  const rows = await db.query<{ ref: string; body: string }>(
    "select s.ref, e.body from events e join submissions s on s.id = e.submission_id where e.workspace = $1 and s.status <> 'tested' order by e.id", [workspace]);
  const found = new Map<string, FieldChecks>();
  for (const r of rows) {
    const e = JSON.parse(r.body) as EventBody;
    if (e.type !== "corrected" && e.type !== "confirmed") continue;
    const d = e.detail as { path: string; note?: string; from?: { value: unknown } | null; to?: { value: unknown } };
    const key = d.path.replace(/\.\d+/g, "");
    const f = found.get(key) ?? { field: names[key] ?? key, corrected: 0, confirmed: 0, latest: { ref: "", by: "", text: "" } };
    f[e.type]++;
    f.latest = { ref: r.ref, by: e.actor, text: e.type === "corrected" ? `${d.from ? String(d.from.value) : "Blank"} changed to ${String(d.to?.value)}` : `Confirmed: ${d.note}` };
    found.set(key, f);
  }
  return [...found.values()].sort((a, b) => b.corrected - a.corrected || b.confirmed - a.confirmed);
}
