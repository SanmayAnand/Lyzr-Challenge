// Which file to open first. Fixed rules with visible reasons, never AI. The broker is shown but never changes the order,
// so nobody gets faster service because of who sent the file. The points are our own assumption.
import type { Submission } from "./store.ts";

const DAY = 86_400_000;
const etDay = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
const many = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

/** Incomplete files that have waited this many working days without a request to the broker are pointed out. */
export const LEFT_WAITING_DAYS = 2;

export function workingDays(from: string, to: string) {
  let n = 0;
  for (let i = 1; i <= Math.min(days(from, to), 400); i++) if (new Date(Date.parse(`${from}T00:00:00Z`) + i * DAY).getUTCDay() % 6) n++;
  return n;
}
export const waited = (s: Submission, now = new Date()) => workingDays(s.receivedDate, etDay(now));
export const waitedText = (n: number) => (n === 0 ? "Arrived today" : `Waiting ${many(n, "working day")}`);

export type Urgency = { points: number; starts: string; startDate: string; waited: number };
export function urgency(s: Submission, now = new Date()): Urgency {
  const start = s.data.facts?.startDate ?? null;
  const left = start ? days(etDay(now), start) : null;
  const wait = waited(s, now);
  const value = s.data.assessment?.tiv ?? s.data.assessment?.scheduleTiv ?? 0;
  const points = (left === null ? 0 : left <= 14 ? 5 : left <= 30 ? 4 : left <= 45 ? 2 : left <= 60 ? 1 : 0) + (wait >= 3 ? 3 : wait >= 1 ? 1 : 0) + (value >= 50_000_000 ? 2 : value >= 10_000_000 ? 1 : 0);
  return { points, waited: wait, startDate: start ?? "9999", starts: left === null ? "No start date" : left < 0 ? "Start date has passed" : left === 0 ? "Starts today" : `Starts in ${many(left, "day")}` };
}

const ranked = (list: Submission[], now: Date) => list.map((s) => ({ s, u: urgency(s, now) }));
type Ranked = ReturnType<typeof ranked>[number];
const moreUrgent = (a: Ranked, b: Ranked) => b.u.points - a.u.points || a.u.startDate.localeCompare(b.u.startDate) || a.s.ref.localeCompare(b.s.ref);

export const byUrgency = (list: Submission[], now = new Date()) => ranked(list, now).sort(moreUrgent);
/** For incomplete files, so an old one cannot be passed over again and again. */
export const byAge = (list: Submission[], now = new Date()) => ranked(list, now).sort((a, b) => b.u.waited - a.u.waited || moreUrgent(a, b));

/** Incomplete files nobody has acted on: no request has gone to the broker. */
export const leftWaiting = (all: Submission[], now = new Date()) =>
  all.filter((s) => s.status === "review" && s.data.assessment?.recommendation === "hold" && waited(s, now) >= LEFT_WAITING_DAYS);
