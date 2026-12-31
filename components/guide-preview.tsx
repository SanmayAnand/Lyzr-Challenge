"use client";
import Link from "next/link";
import { useState } from "react";
import { approveGuide } from "@/lib/actions";
import { buildGuide, guideProblem, roleNames, settingNames, type GuideInUse, type GuideSettings } from "@/lib/guide";
import { assess, canQuote, type Assessment, type Facts } from "@/lib/rules";
import { ActionForm } from "./forms";

export type PastFile = { ref: string; name: string; facts: Facts; open: boolean; quotedBy: { name: string; job: string } | null; decided: string | null };
const keys = Object.keys(settingNames) as (keyof GuideSettings)[];
const advice = { quote: "Quote", refer: "Refer", hold: "Wait for the broker" };
const result = (a: Assessment) => `${advice[a.recommendation]}${a.requiredRole ? ` (${roleNames[a.requiredRole]})` : ""}`;
const plain = (s: string) => Number(s.replace(/[$,\s]/g, "") || NaN);

/** Runs the same rules twice in the browser, once with each guide, so nothing is saved and no AI is used. */
export function GuidePreview({ inUse, files, canApprove }: { inUse: GuideInUse; files: PastFile[]; canApprove: boolean }) {
  const write = (k: keyof GuideSettings, v: number) => (settingNames[k].money ? v.toLocaleString("en-US") : String(v));
  const fresh = () => Object.fromEntries(keys.map((k) => [k, write(k, inUse.settings[k])])) as Record<keyof GuideSettings, string>;
  const [typed, setTyped] = useState(fresh);
  const settings = Object.fromEntries(keys.map((k) => [k, plain(typed[k])])) as GuideSettings;
  const changed = keys.filter((k) => settings[k] !== inUse.settings[k]);
  const problem = guideProblem(settings);
  const [now, next] = [buildGuide(inUse), problem ? null : buildGuide({ version: "new", settings })];
  const rows = !next ? [] : files.flatMap((f) => {
    const [a, b] = [assess(f.facts, now), assess(f.facts, next)];
    const all = (x: Assessment) => [...x.missing, ...x.exceptions];
    // The same finding with a different number in its wording is not a change.
    const extra = (x: Assessment, y: Assessment) => all(x).filter((m) => !all(y).some((n) => n.rule === m.rule && n.locationId === m.locationId)).map((m) => `${m.message}${m.locationId ? ` (location ${m.locationId})` : ""}`);
    const [added, gone] = [extra(b, a), extra(a, b)];
    if (result(a) === result(b) && !added.length && !gone.length) return [];
    const beyond = f.quotedBy && !canQuote(f.quotedBy.job as never, b);
    return [{ f, before: result(a), after: result(b), added, gone, beyond }];
  });
  return (
    <div className="wide-narrow">
      <section className="panel" aria-live="polite">
        <h2>What would change</h2>
        {problem ? <p className="bad">{problem}</p> : !changed.length ? <p>Change a number to see which submissions would get a different result.</p> : (
          <>
            <p className="figure">{rows.length} <span>of {files.length}</span></p>
            <p>{rows.length === 0 ? "No submission would get a different result." : `submission${rows.length === 1 ? "" : "s"} would get a different result.`}</p>
          </>
        )}
        {rows.length > 0 && (
          <ul className="effects">
            {rows.map(({ f, before, after, added, gone, beyond }) => (
              <li key={f.ref}>
                <p><Link href={`/s/${f.ref}`}>{f.name}</Link> <small>{f.ref}</small></p>
                {before === after ? <p>{after}, as before</p> : <p className="diff-values"><del>{before}</del><span aria-hidden>→</span><span className="sr">changed to</span><ins>{after}</ins></p>}
                {added.map((x) => <p key={x} className="bad">New: {x}</p>)}
                {gone.map((x) => <p key={x} className="ok">No longer a problem: {x}</p>)}
                {f.decided && <p className="hint">{f.decided}. That decision stands.{beyond && ` ${f.quotedBy!.name} could not have quoted it under this guide.`}</p>}
                {!f.decided && !f.open && <p className="hint">Already sent on, so it keeps the guide it was checked with.</p>}
              </li>
            ))}
          </ul>
        )}
        <p className="hint">These are only the submissions in this demo. A real change should be tried on several months of past files.</p>
      </section>
      <section className="panel">
        <h2>Guide {inUse.version}</h2>
        <div className="form">
          {keys.map((k) => (
            <label key={k}>{settingNames[k].label}{settingNames[k].money && " ($)"}
              <input inputMode="numeric" value={typed[k]} onChange={(e) => setTyped({ ...typed, [k]: e.target.value })} onBlur={() => Number.isFinite(settings[k]) && setTyped({ ...typed, [k]: write(k, settings[k]) })} />
              {changed.includes(k) && <span className="hint">Now {settingNames[k].money && "$"}{write(k, inUse.settings[k])}</span>}
            </label>
          ))}
          {changed.length > 0 && <div><button type="button" className="link" onClick={() => setTyped(fresh())}>Put back the guide in use</button></div>}
        </div>
        {canApprove ? changed.length > 0 && !problem && (
          <ActionForm action={approveGuide} hidden={Object.fromEntries(keys.map((k) => [k, String(settings[k])]))} button="Approve and use this guide" busy="Approving…">
            <label>Why is it changing?<input name="note" required minLength={10} /></label>
          </ActionForm>
        ) : <p className="hint">Anyone can try changes. Only the Chief Underwriting Officer can approve them.</p>}
      </section>
    </div>
  );
}
