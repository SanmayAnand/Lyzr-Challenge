// Which file to open first. Fixed rules with a visible reason, never AI. The broker is left out on purpose, so nobody
// gets faster service because of who sent the file. The points are our own assumption.
import type { Submission } from "./store.ts";

const DAY = 86_400_000;
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

export function workingDays(from: string, to: string) {
  let n = 0;
  for (let i = 1; i <= Math.min(days(from, to), 400); i++) if (new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY).getUTCDay() % 6) n++;
  return n;
}

export type Urgency = { points: number; reason: string; start: string };
export function urgency(s: Submission, now = new Date()): Urgency {
  const today = etDay(now);
  const start = s.data.facts?.startDate ?? null;
  const left = start ? days(today, start) : null;
  const waited = workingDays(s.receivedDate, today);
  const value = s.data.assessment?.tiv ?? s.data.assessment?.scheduleTiv ?? 0;
  const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  const reasons = [
    { points: left === null ? 0 : left <= 14 ? 5 : left <= 30 ? 4 : left <= 45 ? 2 : left <= 60 ? 1 : 0, text: left === null ? "" : left < 0 ? "Start date has passed" : left === 0 ? "Starts today" : `Starts in ${many(left, "day")}` },
    { points: waited >= 3 ? 3 : waited >= 1 ? 1 : 0, text: `Waiting ${many(waited, "working day")}` },
    { points: value >= 50_000_000 ? 2 : value >= 10_000_000 ? 1 : 0, text: "High insured value" },
  ];
  const top = reasons.reduce((a, b) => (b.points > a.points ? b : a));
  return { points: reasons.reduce((n, r) => n + r.points, 0), reason: top.points ? top.text : reasons[0].text || "New", start: start ?? "9999" };
}

export function byUrgency(list: Submission[], now = new Date()) {
  return list.map((s) => ({ s, u: urgency(s, now) })).sort((a, b) => b.u.points - a.u.points || a.u.start.localeCompare(b.u.start) || a.s.ref.localeCompare(b.s.ref));
}
