import type { Metadata } from "next";
import Link from "next/link";
import { startOver } from "@/lib/actions";
import { getSubmissions } from "@/lib/session";
import { statusNames } from "@/lib/store";
import { day } from "@/lib/view";

export const metadata: Metadata = { title: "Audit records" };

export default async function Audit({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? "").trim().toLowerCase();
  const all = await getSubmissions();
  const found = all.filter((s) => `${s.ref} ${s.data.facts?.businessName ?? s.data.title} ${s.data.broker.firm} ${s.data.decisions.map((d) => d.by).join(" ")}`.toLowerCase().includes(q));
  const random = all[Math.floor(Math.random() * all.length)];
  return (
    <>
      <div className="page-head">
        <div><h1>Audit records</h1><p className="lead">What was known, what was recommended, who decided and why, for every submission.</p></div>
        {random && <Link className="button" href={`/s/${random.ref}/record`} prefetch={false}>Open one at random</Link>}
      </div>
      <section className="panel">
      <form className="search" role="search"><label>Find by business, reference, broker or underwriter<input name="q" defaultValue={q} /></label><button className="plain">Find</button></form>
      <div className="scroll" tabIndex={0} role="region" aria-label="Table">
        <table className="records">
          <thead><tr><th>Business</th><th>Status</th><th>Last decision</th><th>Decided by</th><th>Received</th></tr></thead>
          <tbody>
            {found.map((s) => {
              const last = s.data.decisions.at(-1);
              return <tr key={s.id}><td><Link href={`/s/${s.ref}/record`}>{s.data.facts?.businessName ?? s.data.title}</Link><small>{s.ref}</small></td><td>{statusNames[s.status]}</td><td>{last ? `${last.action[0].toUpperCase()}${last.action.slice(1)}. ${last.reason}` : "None yet"}{last?.override && <small className="bad">Went against the recommendation</small>}</td><td>{last?.by ?? "–"}</td><td>{day(s.receivedDate)}</td></tr>;
            })}
          </tbody>
        </table>
        {!found.length && <p className="empty">Nothing matches “{q}”.</p>}
      </div>
      </section>
      <form action={startOver}><button className="plain">Start again with fresh samples</button></form>
    </>
  );
}
