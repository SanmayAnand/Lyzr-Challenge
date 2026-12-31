import { getSession, liveAllowed } from "@/lib/session";
import { processSubmission } from "@/lib/pipeline";
import { getSubmission } from "@/lib/store";

export const maxDuration = 120;

/** Called by the page while a submission is in line. It either does the work or says when to ask again. */
export async function POST(_: Request, { params }: { params: Promise<{ ref: string }> }) {
  const { db, workspace } = await getSession();
  const { ref } = await params;
  const s = await getSubmission(db, workspace, ref);
  if (!s) return Response.json({ state: "missing" }, { status: 404 });
  const state = await processSubmission(db, s, { allowLive: await liveAllowed() });
  const after = await getSubmission(db, workspace, ref);
  return Response.json({ state, retryAt: after?.retryAt ?? null });
}
