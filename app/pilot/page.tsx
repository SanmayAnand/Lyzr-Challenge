import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Proposed pilot" };

const work = [
  ["Open the oldest email first", "Open the most urgent complete file, or the incomplete file that has waited longest"],
  ["Key details from PDFs and spreadsheets into the policy system", "Check the values an agent has copied, next to the page they came from. The policy record is created when the file is sent on"],
  ["Check each submission against the appetite guide", "See what code found outside the guide, and confirm the insured value"],
  ["Write each request for missing information", "Read, change if needed, and approve a drafted request. When the broker replies, see old and new values together"],
];
const measures = [
  ["Complete submissions with a first response the same day", "9 in 10 or more"],
  ["Incomplete files with a request sent within one working day", "9 in 10 or more"],
  ["Values the agent copied correctly, checked by hand", "99 in 100 or more"],
  ["Time to check one submission", "Under 30 minutes, against about 45 today"],
  ["Planted mistakes that assistants catch", "8 in 10 or more"],
];

export default function Pilot() {
  return (
    <>
      <div className="page-head"><div><h1>Proposed pilot</h1><p className="lead">Where to start, how the work changes, and what should make Tarnfield go on or stop.</p></div></div>
      <div className="two">
        <section className="panel">
          <h2>Where to start</h2>
          <ul>
            <li><strong>Who:</strong> two assistants, one underwriter and one senior underwriter who choose to take part.</li>
            <li><strong>What:</strong> wholesale, retail and office submissions up to $10 million, from any broker. These are common, and an underwriter can decide them.</li>
            <li><strong>Weeks 1 and 2:</strong> side by side. Today&apos;s process stays official, and the two results are compared.</li>
            <li><strong>Weeks 3 to 6:</strong> the product is used for real, and a second person checks one file in five.</li>
          </ul>
        </section>
        <section className="panel">
          <h2>Stop at once if</h2>
          <ul>
            <li>A wrong insured value reaches a quote.</li>
            <li>Anyone quotes above their authority.</li>
            <li>Anything reaches a broker without a person&apos;s approval.</li>
            <li>Underwriters cannot trace a figure to its source.</li>
          </ul>
          <p>Fix the cause and test again before restarting.</p>
        </section>
      </div>
      <section className="panel">
        <h2>Go on to more teams if, over weeks 3 to 6</h2>
        <div className="scroll" tabIndex={0} role="region" aria-label="Measures for going on"><table className="facts"><thead><tr><th>Measure</th><th>Needed</th></tr></thead><tbody>{measures.map(([m, n]) => <tr key={m}><td>{m}</td><td>{n}</td></tr>)}</tbody></table></div>
        <p className="hint">These targets are our proposal. Tarnfield has not chosen a pilot or its measures, and the first two weeks may show that a target needs to change.</p>
      </section>
      <section className="panel" id="assistants">
        <h2>How an assistant&apos;s work changes</h2>
        <div className="scroll" tabIndex={0} role="region" aria-label="How an assistant's work changes"><table className="facts"><thead><tr><th>Today</th><th>With this product</th></tr></thead><tbody>{work.map(([a, b]) => <tr key={a}><td>{a}</td><td>{b}</td></tr>)}</tbody></table></div>
        <h3>What stays with people</h3>
        <p>Assistants still decide what goes to a broker and when a file is ready. The agents cannot send a request or move a file on by themselves.</p>
        <h3>Test files</h3>
        <p>Now and then a made-up file with one planted mistake joins the queue. Assistants should be told this before the pilot starts. Results should improve training and the product, not rank people. Tarnfield has not taken a position on test files, so it should agree to them first. <Link href="/performance#tests">See how they are reported</Link>.</p>
      </section>
    </>
  );
}
