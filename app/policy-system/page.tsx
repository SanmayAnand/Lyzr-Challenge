import type { Metadata } from "next";
import { readRecords } from "@/lib/policy-system";
import { getSession } from "@/lib/session";
import { moment, usd } from "@/lib/view";

export const metadata: Metadata = { title: "Policy system" };

export default async function PolicySystem() {
  const { db, workspace } = await getSession();
  const records = await readRecords(db, workspace);
  return (
    <>
      <div className="page-head"><div><h1>Policy system stand-in</h1><p className="lead">Plays the part of Tarnfield&apos;s own system. Records arrive here once an assistant has checked a submission. The API is at <a href="/api/policy-system">/api/policy-system</a>.</p></div></div>
      {records.length === 0 ? <p className="panel">No records yet. Send a submission to an underwriter to create one.</p> : (
        <div className="panel scroll" tabIndex={0} role="region" aria-label="Table"><table className="records"><thead><tr><th>Business</th><th className="num">Insured value</th><th>Record</th><th>Submission</th><th>Created</th></tr></thead>
          <tbody>{records.map((r) => <tr key={r.id}><td>{String(r.record.businessName)}</td><td className="num">{usd(r.record.totalInsuredValue as number)}</td><td>{r.id}</td><td>{r.submissionRef}</td><td>{moment(r.createdAt)}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
