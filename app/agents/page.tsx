import type { Metadata } from "next";
import { readdir, readFile } from "node:fs/promises";
import Link from "next/link";
import { ActionForm } from "@/components/forms";
import { approveChange } from "@/lib/actions";
import { readEvents } from "@/lib/audit";
import { changes } from "@/lib/changes";
import { usageToday } from "@/lib/dbgate";
import { models } from "@/lib/gemini";
import { guide } from "@/lib/guide";
import { fieldChecks } from "@/lib/insights";
import { READER_VERSION } from "@/lib/reader";
import { getSession } from "@/lib/session";
import { moment, usd } from "@/lib/view";
import { samples } from "@/samples/submissions";

export const metadata: Metadata = { title: "Agents" };
type Test = { readerVersion: string; model: string; total: number; wrong: string[]; unverified: string[] };

async function readerTests() {
  const names = (await readdir("results").catch(() => [])).filter((n) => /^TF-\d+\.gemini/.test(n)).sort();
  const all = await Promise.all(names.map(async (n) => ({ id: n.slice(0, 7), ...(JSON.parse(await readFile(`results/${n}`, "utf8")) as Test) })));
  return all.filter((t) => t.readerVersion === READER_VERSION && t.total);
}

export default async function Agents() {
  const { db, workspace, person } = await getSession();
  const [tests, { events }, usage, checked] = await Promise.all([readerTests(), readEvents(db, workspace, null), usageToday(db, [...new Set([...models.read(), ...models.write()])]), fieldChecks(db, workspace)]);
  const right = tests.reduce((n, t) => n + t.total - t.wrong.length, 0);
  const total = tests.reduce((n, t) => n + t.total, 0);
  const c = guide.claims;
  return (
    <>
      <div className="page-head"><div><h1>Agents</h1><p className="lead">What they do, how they are tested, and who approved the version in use.</p></div></div>
      <div className="two">
        <section className="panel"><h2>What agents do</h2><ul><li>Read the files, scans and photos, and copy out each value with its source.</li><li>Write a short summary and draft the request to the broker.</li></ul><p>Code checks that each value appears where the agent says it does, and that the summary uses no unknown numbers.</p></section>
        <section className="panel"><h2>What they cannot do</h2><ul><li>Quote, decline or refer. Only a named person can.</li><li>Change the recommendation. Fixed rules set it.</li><li>Send anything to a broker without approval.</li><li>See which broker sent the file, or whether it may be a duplicate, when writing the summary.</li></ul></section>
      </div>
      <section className="panel">
        <h2>Reading test</h2>
        {tests.length ? <p>{right} of {total} values right across {tests.length} made-up submissions. The figures say little about real broker files, which need their own test before a pilot.</p> : <p>This version has not been tested yet.</p>}
        <div className="scroll" tabIndex={0} role="region" aria-label="Table"><table className="facts"><thead><tr><th>Submission</th><th>What it tests</th><th className="num">Values right</th><th className="num">Sent to a person</th></tr></thead>
          <tbody>{tests.map((t) => <tr key={t.id + t.model}><td>{t.id}</td><td>{samples.find((s) => s.id === t.id)?.title}</td><td className="num">{t.total - t.wrong.length} of {t.total}</td><td className="num">{t.unverified.length}</td></tr>)}</tbody></table></div>
      </section>
      <section className="panel">
        <h2>Product tests</h2>
        <p>Last full run on Dec 31, 2026: every test passed.</p>
        <ul>
          <li>51 unit tests cover the rules at each limit, source checks, scans, authority, corrections, reminders, the audit record and AI usage limits.</li>
          <li>10 system tests use the whole product in a real browser, from a broker's files to a decision and its exported record. One reads new files with live AI.</li>
          <li>They also check that visitors cannot see each other's files, that bad uploads are refused, and that every page fits a phone and passes automated accessibility checks.</li>
        </ul>
      </section>
      <section className="panel" id="corrections">
        <h2>What people corrected</h2>
        {checked.length === 0 ? <p>Nothing yet. When someone fixes or confirms a value, it is counted here, so the next version can be tested on what the agent finds hard.</p> : (
          <>
            <p>A value corrected often should become a new test before the next version is approved.</p>
            <div className="scroll" tabIndex={0} role="region" aria-label="Corrected values"><table className="facts"><thead><tr><th>Value</th><th className="num">Corrected</th><th className="num">Confirmed</th><th>Latest</th></tr></thead>
              <tbody>{checked.map((c) => <tr key={c.field}><td>{c.field}</td><td className="num">{c.corrected}</td><td className="num">{c.confirmed}</td><td>{c.latest.text}<small><Link href={`/s/${c.latest.ref}/record`}>{c.latest.ref}</Link>, {c.latest.by}</small></td></tr>)}</tbody></table></div>
          </>
        )}
      </section>
      <section className="panel">
        <h2>Versions in use</h2>
        <ol className="trail">
          {changes.map((x) => {
            const ok = events.find((e) => e.type === "approved" && (e.detail as { version?: string })?.version === x.version);
            return (
              <li key={x.version}><span>{x.version}</span><div><strong>{x.part}</strong><p>{x.what}</p><small>Tested by: {x.testedBy}</small>
                {ok ? <p className="ok">Approved by {ok.actor}, {moment(ok.at)}</p> : person.job === "cuo" ? <ActionForm action={approveChange} hidden={{ version: x.version }} button="Approve this version" kind="plain" /> : <p className="bad">Not approved yet. The Chief Underwriting Officer approves changes.</p>}
              </div></li>
            );
          })}
        </ol>
      </section>
      <div className="two">
        <section className="panel"><h2>Rules in guide {guide.version}</h2>
          <ul>
            <li>Underwriters quote up to {usd(guide.authority[0].maxTiv)}, seniors up to {usd(guide.authority[1].maxTiv)}, then the Chief Underwriting Officer.</li>
            <li>Any exception below is referred to at least a senior.</li>
            <li>Industries: {guide.industries.accepted.join(", ")}.</li>
            <li>States: {guide.states.accepted.join(", ")}.</li>
            <li>Construction: {guide.construction.accepted.join(", ")}.</li>
            <li>Built in {guide.buildings.oldestYearBuilt} or later. Sprinklers in buildings worth over {usd(guide.buildings.sprinklersRequiredAbove)}.</li>
            <li>Over {c.years} years: up to {c.maxCount} claims, {usd(c.maxTotal)} in total and {usd(c.maxSingle)} for any one. Claims history no more than {c.maxAgeDays} days old.</li>
          </ul>
          <p className="hint">The authority limits and the referral of any exception come from the client. The rest is our own demo guide.</p>
        </section>
        <section className="panel"><h2>AI use today</h2><ul>{usage.map((u) => <li key={u.model}>{u.model}: {u.used} of {u.limit} requests</li>)}</ul><p className="hint">If a limit is reached, new files wait in line and everything else keeps working.</p></section>
      </div>
    </>
  );
}
