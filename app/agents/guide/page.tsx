import type { Metadata } from "next";
import { GuidePreview } from "@/components/guide-preview";
import { approvedGuides, guideInUse } from "@/lib/guide-in-use";
import { people } from "@/lib/people";
import { getSession, getSubmissions } from "@/lib/session";
import { moment } from "@/lib/view";

export const metadata: Metadata = { title: "Try a guide change" };

export default async function GuidePage() {
  const { db, workspace, person } = await getSession();
  const all = await getSubmissions();
  const [inUse, approved] = await Promise.all([guideInUse(db, workspace), approvedGuides(db, workspace)]);
  const files = all.filter((s) => s.data.facts && s.status !== "tested").map((s) => {
    const last = s.data.decisions.at(-1);
    const final = last && s.status !== "ready" ? last : null;
    return {
      ref: s.ref, name: s.data.facts!.businessName ?? s.data.title, facts: s.data.facts!, open: s.status === "review" || s.status === "waiting" || s.status === "queued",
      decided: final && `${final.action === "quote" ? "Quoted" : "Declined"} by ${final.by}`,
      quotedBy: final?.action === "quote" ? { name: final.by, job: people.find((p) => p.name === final.by)!.job } : null,
    };
  });
  return (
    <>
      <div className="page-head"><div><h1>Try a guide change</h1><p className="lead">See what a new limit would do to the submissions here before anyone approves it.</p></div></div>
      <GuidePreview key={inUse.version} inUse={inUse} files={files} canApprove={person.job === "cuo"} />
      {approved.length > 0 && (
        <section className="panel">
          <h2>Approved changes</h2>
          <ol className="trail">{approved.toReversed().map((g) => <li key={g.version}><time dateTime={g.at}>{moment(g.at)}</time><div><strong>{g.version}</strong><ul>{g.changes.map((c) => <li key={c}>{c}</li>)}</ul><p>{g.note}</p><small>{g.by}</small></div></li>)}</ol>
        </section>
      )}
    </>
  );
}
