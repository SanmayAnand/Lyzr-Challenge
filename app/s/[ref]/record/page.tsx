import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { readEvents } from "@/lib/audit";
import { getSession, getSubmissions } from "@/lib/session";
import { listFiles } from "@/lib/store";
import type { Assessment, Facts } from "@/lib/rules";
import { moment, usd } from "@/lib/view";
import type { Brief } from "@/lib/writer";
import type { Decision } from "@/lib/store";

export const metadata: Metadata = { title: "Audit record" };
type Seen = { decision: Decision; recommendation: string; seen: { files: { name: string; sha256: string }[]; facts: Facts; assessment: Assessment; brief: Brief; readRun: { version: string; model: string }; writeRun: { version: string; model: string } } };

export default async function Record({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = await params;
  const { db, workspace, person } = await getSession();
  const s = (await getSubmissions()).find((x) => x.ref === ref);
  if (!s) notFound();
  const { events, intact } = await readEvents(db, workspace, s.id);
  const files = await listFiles(db, s.id);
  return (
    <>
      <div className="page-head">
        <div><h1>{s.data.facts?.businessName ?? s.data.title}</h1><p className="hint">Audit record for {ref}. <Link href={`/s/${ref}`}>Open the submission</Link></p></div>
        {person.job === "compliance" ? <a className="button" href={`/api/record/${ref}`}>Export this record</a> : <p className="hint">Compliance can export this record.</p>}
      </div>
      <section className="panel">
        <p className={intact ? "ok" : "error"}>{intact ? "Checked. Every entry is unchanged and in order." : "Warning: this record does not match its fingerprints. An entry was changed or removed."}</p>
        <ol className="trail">
          {events.map((e) => {
            const d = e.type === "decision" ? (e.detail as Seen) : null;
            return (
              <li key={e.id} className={d ? "key" : ""}>
                <time dateTime={e.at}>{moment(e.at)}</time>
                <div>
                  <strong>{e.summary}</strong>
                  <small>{e.actor}{e.role !== "agent" && e.role !== "system" && `, ${e.role}`}</small>
                  {d && (
                    <>
                      <p>{d.decision.note}</p>
                      {d.decision.override && <p className="bad">Why it differs from the recommendation: {d.decision.override}</p>}
                      <details><summary>What was known at the time</summary>
                        <dl className="pair">
                          <div><dt>Recommendation</dt><dd>{d.recommendation}</dd></div>
                          <div><dt>Insured value</dt><dd>{usd(d.seen.assessment.tiv)}</dd></div>
                          <div><dt>Guide</dt><dd>{d.seen.assessment.guideVersion}</dd></div>
                          <div><dt>Agents</dt><dd>{d.seen.readRun.version}, {d.seen.writeRun.version}</dd></div>
                          <div><dt>AI model</dt><dd>{d.seen.readRun.model}</dd></div>
                        </dl>
                        <p>{d.seen.brief.summary}</p>
                        <ul>{d.seen.brief.points.map((p, i) => <li key={i}>{p.text}</li>)}</ul>
                        <p className="hint">Files: {d.seen.files.map((f) => f.name).join(", ")}</p>
                      </details>
                    </>
                  )}
                  {e.detail !== undefined && <details><summary>Full entry</summary><pre className="raw">{JSON.stringify(e.detail, null, 2)}</pre></details>}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
      <section className="panel">
        <h2>Files received</h2>
        <ul>{files.map((f) => <li key={f.id}><a href={`/api/files/${f.id}`}>{f.name}</a>, {moment(f.addedAt)}{!f.active && ", replaced by a newer version"}</li>)}</ul>
      </section>
    </>
  );
}
