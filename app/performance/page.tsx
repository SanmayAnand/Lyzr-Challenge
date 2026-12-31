import type { Metadata } from "next";
import Link from "next/link";
import { TimeSaved } from "@/components/time-saved";
import { performance, today } from "@/lib/insights";
import { getSubmissions } from "@/lib/session";
import { usd } from "@/lib/view";

export const metadata: Metadata = { title: "Performance" };

const length = (ms: number) => {
  const minutes = ms / 60_000;
  if (minutes < 1) return "Under a minute";
  const [n, unit] = minutes < 60 ? [minutes, "minute"] : minutes < 1440 ? [minutes / 60, "hour"] : [minutes / 1440, "day"];
  return `${Math.round(n)} ${unit}${Math.round(n) === 1 ? "" : "s"}`;
};

export default async function Performance() {
  const p = performance(await getSubmissions());
  const open = p.held.reduce((n, h) => n + h.refs.length, 0);
  return (
    <>
      <div className="page-head"><div><h1>Performance</h1><p className="lead">How fast brokers get a first response, and what is holding files up.</p></div></div>
      <section className="sheet-panel figures">
        <div><h2>First response, half are faster than</h2><p className="figure">{p.medianMs === null ? "None yet" : length(p.medianMs)}</p><p className="hint">Today it averages {today.firstResponseDays} working days.</p></div>
        <div><h2>Answered the same day</h2><p className="figure">{p.sameDay} <span>of {p.answered}</span></p><p className="hint">The goal is every complete submission.</p></div>
        <div><h2>Still open</h2><p className="figure">{open} <span>of {p.total}</span></p><p className="hint">{p.decided.quote} quoted, {p.decided.decline} declined, {p.decided.refer} referred up.</p></div>
      </section>
      <p className="hint below">Measured from when a file reached this product to the first request or decision. These are your own clicks in the demo, so they show how it is measured, not what to expect.</p>
      <div className="wide-narrow">
        <section className="panel">
          <h2>What is holding files up</h2>
          {p.held.length === 0 ? <p>Nothing. Every file has a decision.</p> : (
            <ul className="held">
              {p.held.map((h) => (
                <li key={h.why}>
                  <span className="count">{h.refs.length}</span>
                  <div><strong>{h.why}</strong><small>{h.value ? `${usd(h.value)} insured value` : "Insured value not known yet"}</small>
                    <p>{h.refs.map((r, i) => <span key={r.ref}>{i > 0 && ", "}<Link href={`/s/${r.ref}`}>{r.name}</Link></span>)}</p></div>
                </li>
              ))}
            </ul>
          )}
          {p.decided.against > 0 && <p>{p.decided.against} decision{p.decided.against > 1 ? "s" : ""} went against the recommendation. <Link href="/audit">See why in the audit records</Link>.</p>}
        </section>
        <TimeSaved perMonth={today.perMonth} minutesNow={today.minutesEach} assistants={today.assistants} />
      </div>
    </>
  );
}
