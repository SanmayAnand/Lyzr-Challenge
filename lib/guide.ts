// Demo appetite guide, written by us. The client allowed this; it is not Tarnfield policy.
// Items marked (client) were confirmed by the client. Everything else is an assumption.
export const guide = {
  version: "2026.12-demo-2",
  // (client) Limits include the stated amount: exactly $10 million is within an underwriter's authority.
  authority: [
    { role: "underwriter", maxTiv: 10_000_000 },
    { role: "senior", maxTiv: 50_000_000 },
    { role: "cuo", maxTiv: Infinity },
  ],
  // A guide exception is a referral, so it needs someone above an ordinary underwriter.
  exceptionMinimumRole: "senior",
  industries: {
    accepted: ["wholesale distribution", "light manufacturing", "retail", "professional offices", "hospitality", "building owner"],
    notAccepted: ["woodworking", "foundry", "chemicals", "waste and recycling", "nightclub", "fireworks"],
  },
  states: {
    accepted: ["CT", "GA", "IL", "IN", "KY", "MA", "MI", "MN", "MO", "NC", "NJ", "NY", "OH", "PA", "TN", "TX", "VA", "WI"],
  },
  construction: {
    accepted: ["joisted masonry", "non-combustible", "masonry non-combustible", "modified fire resistive", "fire resistive"],
    // Short forms that brokers use, including the standard ISO class numbers.
    aliases: {
      fr: "fire resistive", "iso 6": "fire resistive", mfr: "modified fire resistive", "iso 5": "modified fire resistive",
      mnc: "masonry non-combustible", "iso 4": "masonry non-combustible", "masonry noncombustible": "masonry non-combustible",
      nc: "non-combustible", "iso 3": "non-combustible", noncombustible: "non-combustible",
      jm: "joisted masonry", "iso 2": "joisted masonry", "iso 1": "frame", "wood frame": "frame",
    } as Record<string, string>,
  },
  buildings: { oldestYearBuilt: 1970, sprinklersRequiredAbove: 5_000_000 },
  claims: { years: 5, maxCount: 2, maxTotal: 250_000, maxSingle: 100_000, maxAgeDays: 90 },
} as const;

/** The numbers in the guide that the Chief Underwriting Officer can change on the Agents page. */
export type GuideSettings = { underwriterMax: number; seniorMax: number; oldestYearBuilt: number; sprinklersAbove: number; maxCount: number; maxTotal: number; maxSingle: number; maxAgeDays: number };
export type GuideInUse = { version: string; settings: GuideSettings };
export const firstGuide: GuideInUse = {
  version: guide.version,
  settings: {
    underwriterMax: guide.authority[0].maxTiv, seniorMax: guide.authority[1].maxTiv, oldestYearBuilt: guide.buildings.oldestYearBuilt, sprinklersAbove: guide.buildings.sprinklersRequiredAbove,
    maxCount: guide.claims.maxCount, maxTotal: guide.claims.maxTotal, maxSingle: guide.claims.maxSingle, maxAgeDays: guide.claims.maxAgeDays,
  },
};
export const settingNames: Record<keyof GuideSettings, { label: string; money: boolean; min: number; max: number }> = {
  underwriterMax: { label: "Underwriter can quote up to", money: true, min: 100_000, max: 1_000_000_000 },
  seniorMax: { label: "Senior underwriter can quote up to", money: true, min: 100_000, max: 1_000_000_000 },
  oldestYearBuilt: { label: "Oldest year built", money: false, min: 1800, max: 2030 },
  sprinklersAbove: { label: "Sprinklers needed in buildings worth over", money: true, min: 0, max: 1_000_000_000 },
  maxCount: { label: "Most claims in five years", money: false, min: 0, max: 100 },
  maxTotal: { label: "Most losses in five years", money: true, min: 0, max: 1_000_000_000 },
  maxSingle: { label: "Largest single loss", money: true, min: 0, max: 1_000_000_000 },
  maxAgeDays: { label: "Oldest claims history, in days", money: false, min: 1, max: 730 },
};
export function guideProblem(s: GuideSettings): string | null {
  for (const [key, { label, min, max }] of Object.entries(settingNames)) {
    const v = s[key as keyof GuideSettings];
    if (!Number.isInteger(v) || v < min || v > max) return `${label}: use a whole number from ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}.`;
  }
  return s.seniorMax > s.underwriterMax ? null : "A senior underwriter's limit must be higher than an underwriter's.";
}

type Changeable = {
  version: string;
  authority: { role: Role; maxTiv: number }[];
  buildings: { oldestYearBuilt: number; sprinklersRequiredAbove: number };
  claims: { years: number; maxCount: number; maxTotal: number; maxSingle: number; maxAgeDays: number };
};
export type Guide = Omit<typeof guide, keyof Changeable> & Changeable;
export function buildGuide({ version, settings: s }: GuideInUse): Guide {
  return {
    ...guide, version,
    authority: [{ role: "underwriter", maxTiv: s.underwriterMax }, { role: "senior", maxTiv: s.seniorMax }, { role: "cuo", maxTiv: Infinity }],
    buildings: { oldestYearBuilt: s.oldestYearBuilt, sprinklersRequiredAbove: s.sprinklersAbove },
    claims: { years: guide.claims.years, maxCount: s.maxCount, maxTotal: s.maxTotal, maxSingle: s.maxSingle, maxAgeDays: s.maxAgeDays },
  };
}

export const roleNames = { underwriter: "underwriter", senior: "senior underwriter", cuo: "Chief Underwriting Officer" } as const;

export type Role = (typeof guide.authority)[number]["role"];
