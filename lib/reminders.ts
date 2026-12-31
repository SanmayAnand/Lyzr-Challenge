// When to chase a broker, and what to say. The wording is ours, so it uses no AI.
import type { SubmissionData } from "./store.ts";

export const REMIND_AFTER_DAYS = 2;
const ZONE = "America/New_York";
const localDay = (d: Date) => new Date(`${d.toLocaleDateString("en-CA", { timeZone: ZONE })}T00:00:00Z`);

/** Counts Monday to Friday. Public holidays are not taken out. */
export function addWorkingDays(from: Date, days: number) {
  const day = localDay(from);
  while (days > 0) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() % 6 !== 0) days--;
  }
  return day;
}

export function reminderDue(d: Pick<SubmissionData, "requestSent" | "reminders">, today = new Date()) {
  const last = d.reminders?.at(-1) ?? d.requestSent!;
  const on = addWorkingDays(new Date(last.at), REMIND_AFTER_DAYS);
  return { on: on.toISOString().slice(0, 10), due: localDay(today) >= on };
}

export function draftReminder(d: Pick<SubmissionData, "requestSent" | "assessment" | "broker" | "title" | "facts">) {
  const asked = new Date(d.requestSent!.at).toLocaleDateString("en-US", { timeZone: ZONE, month: "long", day: "numeric" });
  const items = [...d.assessment!.missing, ...d.assessment!.conflicts].map((x) => `- ${x.message}${x.locationId ? ` (location ${x.locationId})` : ""}`);
  const name = d.facts?.businessName ?? d.title;
  return {
    subject: `Reminder: ${d.requestSent!.subject}`,
    body: `Hello${d.broker.contact ? ` ${d.broker.contact.split(" ")[0]}` : ""},\n\nWe wrote on ${asked} about ${name}. We still need this before an underwriter can look at it:\n\n${items.join("\n")}\n\nPlease reply with the document or the corrected figure.\n\nThank you,`,
  };
}
