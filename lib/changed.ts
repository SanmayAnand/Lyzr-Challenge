// Compares what we knew before a broker's reply with what we know after it. No AI involved.
import { roleNames, type Role } from "./guide.ts";
import type { Assessment, Facts } from "./rules.ts";

/** `asked` is false when the broker changed something we did not ask about, which deserves a closer look. */
export type Change = { path: string | null; label: string; before: string; after: string; asked: boolean };
export type Changes = { items: Change[]; results: { label: string; before: string; after: string }[] };
type Known = { facts: Facts; assessment: Assessment };

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const show = (v: unknown, money = false) => (v === null || v === undefined || v === "" ? "Missing" : typeof v === "boolean" ? (v ? "Yes" : "No") : money ? usd(v as number) : String(v));

const top = [["businessName", "Business", "M-NAME"], ["taxId", "Tax ID", "M-TAXID"], ["industry", "Industry", "M-INDUSTRY"], ["startDate", "Insurance starts", "M-START"], ["statedTiv", "Insured value on the application", "M-TIV"]] as const;
const perLocation = [
  ["address", "address", ""], ["state", "state", "M-STATE"], ["construction", "construction", "M-CONSTRUCTION"], ["yearBuilt", "year built", "M-YEAR"], ["areaSqFt", "square feet", "M-AREA"],
  ["sprinklered", "sprinklers", "M-SPRINKLERS"], ["buildingValue", "building value", "M-BUILDING-VALUE"], ["contentsValue", "contents value", "M-CONTENTS-VALUE"], ["incomeValue", "business income value", "M-INCOME-VALUE"],
] as const;
const claimsText = (c: Facts["claims"]) => (!c ? "Missing" : `${c.losses.length === 0 ? "No claims" : `${c.losses.length} claim${c.losses.length > 1 ? "s" : ""}, ${usd(c.losses.reduce((n, x) => n + (x.amount ?? 0), 0))} in total`}, as of ${c.asOf ?? "an unknown date"}`);
const advice = { quote: "Quote", refer: "Refer", hold: "Wait for the broker" };
const who = (r: Role | null) => (r ? roleNames[r][0].toUpperCase() + roleNames[r].slice(1) : "Not known");

export function whatChanged(before: Known, after: Known): Changes {
  const items: Change[] = [];
  const raised = [...before.assessment.missing, ...before.assessment.conflicts];
  const asked = (rule: string, location?: string) => raised.some((x) => x.rule === rule && x.locationId === location);
  const valuesDisagreed = asked("C-TIV");
  const add = (path: string | null, label: string, a: unknown, b: unknown, wasAsked: boolean, money = false) => {
    if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) items.push({ path, label, before: show(a, money), after: show(b, money), asked: wasAsked });
  };

  for (const [key, label, rule] of top) add(key, label, before.facts[key], after.facts[key], asked(rule) || (key === "statedTiv" && valuesDisagreed), key === "statedTiv");

  const known = new Map(before.facts.locations.map((l) => [l.id, l]));
  after.facts.locations.forEach((l, i) => {
    const old = known.get(l.id);
    known.delete(l.id);
    if (!old) return void items.push({ path: `locations.${i}.address`, label: `Location ${l.id}`, before: "Not listed", after: l.address || "Added", asked: asked("M-LOCATIONS") });
    for (const [key, label, rule] of perLocation) {
      const money = key.endsWith("Value");
      add(`locations.${i}.${key}`, `Location ${l.id} ${label}`, old[key], l[key], asked(rule, l.id) || (money && valuesDisagreed), money);
    }
  });
  for (const l of known.values()) items.push({ path: null, label: `Location ${l.id}`, before: l.address || "Listed", after: "Removed", asked: false });

  if (JSON.stringify(before.facts.claims) !== JSON.stringify(after.facts.claims))
    items.push({ path: after.facts.claims ? "claims.asOf" : null, label: "Claims history", before: claimsText(before.facts.claims), after: claimsText(after.facts.claims), asked: raised.some((x) => x.rule.startsWith("M-CLAIM")) });

  const results = [
    { label: "Agreed insured value", before: before.assessment.tiv === null ? "Not agreed" : usd(before.assessment.tiv), after: after.assessment.tiv === null ? "Not agreed" : usd(after.assessment.tiv) },
    { label: "Recommendation", before: advice[before.assessment.recommendation], after: advice[after.assessment.recommendation] },
    { label: "Who can quote", before: who(before.assessment.requiredRole), after: who(after.assessment.requiredRole) },
  ].filter((x) => x.before !== x.after);
  return { items, results };
}
