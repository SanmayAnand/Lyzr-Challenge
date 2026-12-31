import type { Role } from "./guide.ts";

export type Job = "assistant" | Role | "compliance";
export type Person = { id: string; name: string; job: Job; title: string };

// Made-up staff. The demo lets a visitor act as any of them; a real product would use the company's sign-in.
export const people: Person[] = [
  { id: "maya", name: "Maya Okafor", job: "assistant", title: "Underwriting assistant" },
  { id: "luis", name: "Luis Herrera", job: "assistant", title: "Underwriting assistant" },
  { id: "hannah", name: "Hannah Brandt", job: "underwriter", title: "Underwriter" },
  { id: "derek", name: "Derek Sloan", job: "underwriter", title: "Underwriter" },
  { id: "anita", name: "Anita Rao", job: "senior", title: "Senior underwriter" },
  { id: "victor", name: "Victor Lindqvist", job: "cuo", title: "Chief Underwriting Officer" },
  { id: "grace", name: "Grace Whitlock", job: "compliance", title: "Compliance lead" },
];

export const personById = (id: string | undefined) => people.find((p) => p.id === id);
const ladder: Job[] = ["underwriter", "senior", "cuo"];
/** 0 to 2 for people who can decide, -1 for everyone else. */
export const deciderRank = (job: Job) => ladder.indexOf(job);
