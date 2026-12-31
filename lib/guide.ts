// Demo appetite guide, written by us. The client allowed this; it is not Tarnfield policy.
// Items marked (client) were confirmed by the client. Everything else is an assumption.
export const guide = {
  version: "2026.12-demo-1",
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
  },
  states: {
    accepted: ["CT", "GA", "IL", "IN", "KY", "MA", "MI", "MN", "MO", "NC", "NJ", "NY", "OH", "PA", "TN", "TX", "VA", "WI"],
  },
  construction: {
    accepted: ["joisted masonry", "non-combustible", "masonry non-combustible", "modified fire resistive", "fire resistive"],
  },
  buildings: { oldestYearBuilt: 1970, sprinklersRequiredAbove: 5_000_000 },
  claims: { years: 5, maxCount: 2, maxTotal: 250_000, maxSingle: 100_000, maxAgeDays: 90 },
} as const;

export const roleNames = { underwriter: "underwriter", senior: "senior underwriter", cuo: "Chief Underwriting Officer" } as const;

export type Role = (typeof guide.authority)[number]["role"];
