import { guide as firstVersion, type Guide, type Role } from "./guide.ts";

export type Location = {
  id: string;
  address: string;
  state: string | null;
  construction: string | null;
  yearBuilt: number | null;
  areaSqFt: number | null;
  sprinklered: boolean | null;
  buildingValue: number | null;
  contentsValue: number | null;
  incomeValue: number | null;
};

export type Facts = {
  receivedDate: string; // YYYY-MM-DD
  businessName: string | null;
  taxId: string | null;
  industry: string | null;
  startDate: string | null;
  statedTiv: number | null;
  locations: Location[];
  /** Pages that the numbering says should be there, such as "Page 2 of 3 of schedule.pdf". */
  missingPages?: string[];
  claims: { asOf: string | null; losses: { date: string | null; amount: number | null }[] } | null;
};

export type Finding = { rule: string; message: string; locationId?: string };

export type Assessment = {
  guideVersion: string;
  missing: Finding[];
  conflicts: Finding[];
  exceptions: Finding[];
  scheduleTiv: number | null;
  /** Null until the insured value is known and agreed. */
  tiv: number | null;
  requiredRole: Role | null;
  recommendation: "quote" | "refer" | "hold";
};

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
export const constructionClass = (s: string) => {
  const key = s.toLowerCase().trim();
  return firstVersion.construction.aliases[key] ?? key;
};
const DAY = 86_400_000;
const time = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function requiredRole(tiv: number, guide: Guide = firstVersion as never): Role {
  return guide.authority.find((a) => tiv <= a.maxTiv)!.role;
}

const rank = (r: Role) => firstVersion.authority.findIndex((a) => a.role === r);

/** Whether someone in this role may quote. If the insured value is not agreed, nobody can. */
export function canQuote(role: Role, a: Pick<Assessment, "requiredRole">): boolean {
  return a.requiredRole !== null && rank(role) >= rank(a.requiredRole);
}

export function assess(f: Facts, guide: Guide = firstVersion as never): Assessment {
  const missing: Finding[] = [];
  const conflicts: Finding[] = [];
  const exceptions: Finding[] = [];

  const need = (value: unknown, rule: string, label: string, locationId?: string) => {
    if (value === null || value === "") missing.push({ rule, message: `${label} is missing`, locationId });
  };

  need(f.businessName, "M-NAME", "Business name");
  need(f.taxId, "M-TAXID", "Tax ID");
  need(f.industry, "M-INDUSTRY", "Industry");
  need(f.startDate, "M-START", "Start date");
  need(f.statedTiv, "M-TIV", "Total insured value on the application");
  for (const page of f.missingPages ?? []) missing.push({ rule: "M-PAGE", message: `${page} is missing` });
  if (f.locations.length === 0) missing.push({ rule: "M-LOCATIONS", message: "Schedule of locations is missing" });

  if (f.industry && !(guide.industries.accepted as readonly string[]).includes(f.industry.toLowerCase()))
    exceptions.push({ rule: "G-INDUSTRY", message: `Industry "${f.industry}" is not in the guide` });

  let scheduleTiv: number | null = f.locations.length ? 0 : null;
  for (const l of f.locations) {
    need(l.state, "M-STATE", "State", l.id);
    need(l.construction, "M-CONSTRUCTION", "Construction type", l.id);
    need(l.yearBuilt, "M-YEAR", "Year built", l.id);
    need(l.areaSqFt, "M-AREA", "Floor area", l.id);
    need(l.sprinklered, "M-SPRINKLERS", "Sprinkler information", l.id);
    need(l.buildingValue, "M-BUILDING-VALUE", "Building value", l.id);
    need(l.contentsValue, "M-CONTENTS-VALUE", "Contents value", l.id);
    need(l.incomeValue, "M-INCOME-VALUE", "Business income value", l.id);

    if (l.buildingValue === null || l.contentsValue === null || l.incomeValue === null) scheduleTiv = null;
    else if (scheduleTiv !== null) scheduleTiv += l.buildingValue + l.contentsValue + l.incomeValue;

    if (l.state && !(guide.states.accepted as readonly string[]).includes(l.state.toUpperCase()))
      exceptions.push({ rule: "G-STATE", message: `${l.state} is not in the guide`, locationId: l.id });
    if (l.construction && !(guide.construction.accepted as readonly string[]).includes(constructionClass(l.construction)))
      exceptions.push({ rule: "G-CONSTRUCTION", message: `Construction type "${l.construction}" is not in the guide`, locationId: l.id });
    if (l.yearBuilt !== null && l.yearBuilt < guide.buildings.oldestYearBuilt)
      exceptions.push({ rule: "G-AGE", message: `Built in ${l.yearBuilt}, before ${guide.buildings.oldestYearBuilt}`, locationId: l.id });
    if (l.sprinklered === false && (l.buildingValue ?? 0) > guide.buildings.sprinklersRequiredAbove)
      exceptions.push({ rule: "G-SPRINKLERS", message: `No sprinklers in a building worth over ${usd(guide.buildings.sprinklersRequiredAbove)}`, locationId: l.id });
  }

  if (f.statedTiv !== null && scheduleTiv !== null && f.statedTiv !== scheduleTiv)
    conflicts.push({ rule: "C-TIV", message: `Application says ${usd(f.statedTiv)}, but the schedule adds up to ${usd(scheduleTiv)}` });

  const c = guide.claims;
  if (!f.claims) missing.push({ rule: "M-CLAIMS", message: "Claims history is missing" });
  else {
    if (!f.claims.asOf) missing.push({ rule: "M-CLAIMS-DATE", message: "Claims history has no date" });
    else if (time(f.receivedDate) - time(f.claims.asOf) > c.maxAgeDays * DAY)
      missing.push({ rule: "M-CLAIMS-OLD", message: `Claims history is more than ${c.maxAgeDays} days old` });

    const from = new Date(time(f.receivedDate));
    from.setUTCFullYear(from.getUTCFullYear() - c.years);
    const losses: { date: string; amount: number }[] = [];
    f.claims.losses.forEach(({ date, amount }, i) => {
      if (date === null || amount === null) missing.push({ rule: "M-CLAIM", message: `Claim ${i + 1} has no readable date or amount` });
      else losses.push({ date, amount });
    });
    const recent = losses.filter((x) => time(x.date) >= from.getTime());
    const total = recent.reduce((sum, x) => sum + x.amount, 0);
    const largest = Math.max(0, ...recent.map((x) => x.amount));
    if (recent.length > c.maxCount) exceptions.push({ rule: "G-CLAIMS-COUNT", message: `${recent.length} claims in ${c.years} years` });
    if (total > c.maxTotal) exceptions.push({ rule: "G-CLAIMS-TOTAL", message: `${usd(total)} in losses over ${c.years} years` });
    if (largest > c.maxSingle) exceptions.push({ rule: "G-CLAIMS-SINGLE", message: `Largest loss is ${usd(largest)}` });
  }

  const agreed = conflicts.length === 0 && f.statedTiv !== null && scheduleTiv !== null;
  const tiv = agreed ? scheduleTiv : null;
  let role = tiv === null ? null : requiredRole(tiv, guide);
  if (role && exceptions.length && rank(role) < rank(guide.exceptionMinimumRole)) role = guide.exceptionMinimumRole;
  return {
    guideVersion: guide.version,
    missing,
    conflicts,
    exceptions,
    scheduleTiv,
    tiv,
    requiredRole: role,
    recommendation: missing.length || conflicts.length ? "hold" : exceptions.length ? "refer" : "quote",
  };
}
