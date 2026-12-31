// Shapes a submission for the screen. Safe to import from client components.
import type { Word } from "./ocr";
import type { Extraction } from "./reader";
import type { Facts } from "./rules";
import type { Submission } from "./store";

export type Source = { file: string; ref: string; quote: string };
export type Field = { path: string; label: string; display: string; raw: string; source: Source | null; state: "matched" | "check" | "missing" | "corrected" | "confirmed"; by?: string; note?: string; original?: string };
export type DocView = { fileId: string; name: string; kind: "pdf" | "sheet" | "email" | "image"; passages: { ref: string; text: string; words?: Word[] }[] };

export const usd = (n: number | null | undefined) => (n === null || n === undefined ? "Missing" : `$${n.toLocaleString("en-US")}`);
export const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
export const moment = (d: string | Date) => new Date(d).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " ET";
export const place = (s: Source) => (s.ref === "body" ? s.file : s.ref.startsWith("p") && !s.ref.includes("!") ? `${s.file}, page ${s.ref.slice(1)}` : `${s.file}, cell ${s.ref.split("!")[1]}`);

const locationTotal = (l: Facts["locations"][number]) => (l.buildingValue === null || l.contentsValue === null || l.incomeValue === null ? null : l.buildingValue + l.contentsValue + l.incomeValue);
const MONEY = /(statedTiv|Value|amount)$/;
export function buildFields(s: Submission) {
  const x = s.data.extraction!;
  const unit = x.scheduleUnit ? 1000 : 1;
  const find = (root: unknown, path: string) => (path.split(".").reduce<unknown>((n, k) => (n as Record<string, unknown> | null)?.[k], root) ?? null) as { value: unknown; source: Source } | null;
  const show = (path: string, v: unknown) => {
    if (v === null || v === undefined) return "Missing";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (typeof v === "number") return MONEY.test(path) ? usd(v * (/^locations.*Value$/.test(path) ? unit : 1)) : path.endsWith("yearBuilt") ? String(v) : v.toLocaleString("en-US");
    return /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? day(String(v)) : String(v);
  };
  const field = (path: string, label: string): Field => {
    const h = s.data.human[path];
    const item = (h?.kind === "corrected" ? h.to : find(x, path)) as { value: unknown; source: Source } | null;
    const verified = s.data.checks?.find((c) => c.path === path)?.verified;
    return {
      path, label, display: show(path, item?.value), raw: item ? String(item.value) : "", source: item?.source ?? null,
      state: h ? h.kind : item === null ? "missing" : verified ? "matched" : "check",
      by: h?.by, note: h?.note, original: h?.kind === "corrected" ? show(path, (h.from as { value: unknown } | null)?.value) : undefined,
    };
  };
  const details = [["construction", "Construction"], ["yearBuilt", "Built"], ["areaSqFt", "Square feet"], ["sprinklered", "Sprinklers"]] as const;
  const values = [["buildingValue", "Building"], ["contentsValue", "Contents"], ["incomeValue", "Business income"]] as const;
  return {
    tiv: field("statedTiv", "Insured value on the application"),
    unit: x.scheduleUnit ? { ...field("scheduleUnit", "Schedule amounts are in"), display: "Thousands of dollars" } : null,
    business: [field("businessName", "Business"), field("taxId", "Tax ID"), field("industry", "Industry"), field("startDate", "Insurance starts")],
    industryClass: x.industryClass,
    columns: values.map(([, label]) => label),
    locations: x.locations.map((l: Extraction["locations"][number], i: number) => ({
      id: l.id, total: locationTotal(s.data.facts!.locations[i]), address: field(`locations.${i}.address`, `Location ${l.id} address`), state: field(`locations.${i}.state`, `Location ${l.id} state`),
      details: details.map(([key, label]) => ({ label, field: field(`locations.${i}.${key}`, `Location ${l.id} ${label.toLowerCase()}`) })),
      values: values.map(([key, label]) => field(`locations.${i}.${key}`, `Location ${l.id} ${label.toLowerCase()} value`)),
    })),
    claims: x.claims && { asOf: field("claims.asOf", "Claims history date"), losses: x.claims.losses.map((_, i) => ({ date: field(`claims.losses.${i}.date`, `Claim ${i + 1} date`), amount: field(`claims.losses.${i}.amount`, `Claim ${i + 1} amount`) })) },
    comments: x.brokerComments.map((c, i) => ({ text: c.value, field: field(`brokerComments.${i}`, "Broker's comment") })),
  };
}
export type Fields = ReturnType<typeof buildFields>;
