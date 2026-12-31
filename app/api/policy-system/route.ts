import { readRecords } from "@/lib/policy-system";
import { getSession } from "@/lib/session";

/** Stand-in for the read side of Tarnfield's policy system API. */
export async function GET() {
  const { db, workspace } = await getSession();
  return Response.json({ records: await readRecords(db, workspace) });
}
