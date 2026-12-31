import "server-only";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { getDb } from "./db";
import { people, personById } from "./people";
import { listSubmissions } from "./store";
import { seedWorkspace } from "./workflow";

/** Who is acting, and in which copy of the demo. Loaded once per request. */
export const getSession = cache(async () => {
  const jar = await cookies();
  const workspace = jar.get("workspace")?.value;
  if (!workspace) throw new Error("Cookies are needed to use this demo.");
  return { workspace, person: personById(jar.get("person")?.value) ?? people[0], db: await getDb() };
});

export const getSubmissions = cache(async () => {
  const { db, workspace } = await getSession();
  await seedWorkspace(db, workspace);
  return listSubmissions(db, workspace);
});

// Google's terms require its paid service for people in these places, and this demo uses the free one.
const PAID_ONLY = new Set("AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB".split(" "));
export async function liveAllowed() {
  if (process.env.GEMINI_PAID === "true") return true;
  return !PAID_ONLY.has((await headers()).get("x-vercel-ip-country") ?? "");
}
