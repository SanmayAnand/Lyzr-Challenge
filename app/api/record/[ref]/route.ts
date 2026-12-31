import { readEvents } from "@/lib/audit";
import { getSession } from "@/lib/session";
import { getSubmission, listFiles } from "@/lib/store";

/** The full audit record as a file. */
export async function GET(_: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { db, workspace, person } = await getSession();
  const s = await getSubmission(db, workspace, (await params).ref);
  if (!s) return new Response("Not found", { status: 404 });
  if (person.job !== "compliance") return new Response("Only Compliance can export records.", { status: 403 });
  const { events, intact } = await readEvents(db, workspace, s.id);
  const body = { submission: s.ref, status: s.status, exportedAt: new Date().toISOString(), exportedBy: person.name, recordIntact: intact, files: await listFiles(db, s.id), events };
  return new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${s.ref}-record.json"` } });
}
