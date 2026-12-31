import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ask, answerFields } from "@/components/ask";
import { ActionForm, DecisionForm } from "@/components/forms";
import { Processing } from "@/components/processing";
import { Review, Value } from "@/components/review";
import { confirmTiv, decide, duplicateChecked as saveDuplicateCheck, readAgain, sampleReply, sendReminder, sendRequest, sendToUnderwriter, uploadReply } from "@/lib/actions";
import { roleNames } from "@/lib/guide";
import { canAsk, questionLimits, questionsLeft } from "@/lib/questions";
import { draftReminder, reminderDue } from "@/lib/reminders";
import { deciderRank, people, personById, type Person } from "@/lib/people";
import { canQuote } from "@/lib/rules";
import { getSession, getSubmissions } from "@/lib/session";
import { listFiles, loadDocuments, statusNames, type Submission } from "@/lib/store";
import { buildFields, day, moment, usd, type DocView, type Field } from "@/lib/view";
import { blockers, goesAgainst, hasSampleReply, reasons } from "@/lib/workflow";

type Props = { params: Promise<{ ref: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await params).ref };
}

const recommendationNames = { quote: "Quote", refer: "Refer", hold: "Wait for the broker" };

export default async function SubmissionPage({ params }: Props) {
  const { ref } = await params;
  const { db, person } = await getSession();
  const s = (await getSubmissions()).find((x) => x.ref === ref);
  if (!s) notFound();
  const d = s.data;
  const head = (
    <div className="page-head" data-status={s.status} data-changed={d.changes ? "yes" : undefined}>
      <div>
        <h1>{d.facts?.businessName ?? d.title}</h1>
        <p className="lead">{s.ref}{d.broker.firm && `, from ${d.broker.contact} at ${d.broker.firm}`}. <Link href={`/s/${s.ref}/record`}>See the audit record</Link></p>
      </div>
      <Steps s={s} />
    </div>
  );
  const readAgainForm = <ActionForm action={readAgain} hidden={{ ref }} button="Read the files again" kind="plain" />;
  if (s.status === "queued") return <>{head}<Processing refName={ref} /></>;
  if (!d.extraction || !d.assessment || s.status === "failed")
    return <>{head}<section className="panel"><h2>The files could not be read</h2><p>{d.error}</p>{person.job === "assistant" && readAgainForm}</section></>;

  const a = d.assessment;
  const f = buildFields(s);
  const docs: DocView[] = (await loadDocuments(db, s.id)).map(({ fileId, name, kind, passages }) => ({ fileId, name, kind, passages: kind === "pdf" ? passages.filter((p) => p.words) : passages }));
  const all = [f.tiv, ...(f.unit ? [f.unit] : []), ...f.business, ...f.locations.flatMap((l) => [l.address, l.state, ...l.details.map((x) => x.field), ...l.values]), ...(f.claims ? [f.claims.asOf, ...f.claims.losses.flatMap((x) => [x.date, x.amount])] : []), ...f.comments.map((c) => c.field), ...answerFields(d.questions ?? [])];
  const checking = person.job === "assistant" && s.status === "review";
  const byEvidence = new Map(d.evidence!.map((e) => [e.id, e.text]));

  return (
    <>
      {head}
      <Review docs={docs} fields={all} canEdit={checking} refName={ref} first={f.tiv.path}>
        <section className={`panel tiv ${a.tiv === null ? "disputed" : ""}`}>
          <h2>Total insured value</h2>
          <p className="figure">{a.tiv === null ? "Not agreed" : usd(a.tiv)}</p>
          <dl className="pair">
            <div><dt>Application says</dt><dd><Value field={f.tiv} /></dd></div>
            <div><dt>Schedule adds up to</dt><dd>{usd(a.scheduleTiv)}</dd></div>
            {f.unit && <div><dt>Schedule is in</dt><dd><Value field={f.unit} /></dd></div>}
          </dl>
          {d.tivConfirmed ? <p className="ok">Checked by {d.tivConfirmed.by}, {moment(d.tivConfirmed.at)}</p>
            : checking && a.tiv !== null && <ActionForm action={confirmTiv} hidden={{ ref }} button="I have checked this value" />}
        </section>

        {s.status === "tested" && <NextStep s={s} person={person} files={[]} />}

        {d.changes && s.status !== "waiting" && <WhatChanged s={s} fields={all} />}

        <Findings s={s} checking={checking} />

        <section className="panel">
          <h2>Recommendation</h2>
          <p className={`recommend ${a.recommendation}`}>{recommendationNames[a.recommendation]}</p>
          <p className="hint">{a.requiredRole ? `Needs ${a.requiredRole === "cuo" ? "the" : a.requiredRole === "senior" ? "a" : "an"} ${roleNames[a.requiredRole]}.` : "Who can decide depends on the agreed insured value."} Set by guide {a.guideVersion}, not by AI.</p>
          <p>{d.brief!.summary}</p>
          <ul className="points">
            {d.brief!.points.map((p, i) => (
              <li key={i}>{p.text}</li>
            ))}
          </ul>
          <details><summary>Show the evidence behind this</summary>
            <ol className="evidence">{d.brief!.points.map((p, i) => <li key={i}>{p.text}<ul>{p.evidence.map((id) => <li key={id}>{byEvidence.get(id) ?? "Unknown evidence"}</li>)}</ul></li>)}</ol>
          </details>
          {d.briefProblems!.length > 0 && <div className="warn-box"><strong>Check this summary before relying on it</strong><ul>{d.briefProblems!.map((p) => <li key={p}>{p}</li>)}</ul></div>}
          <p className="hint">{d.writeRun!.model === "none" ? "Summary put together from the rules, without AI." : `Summary written by AI (${d.writeRun!.model}).`}</p>
        </section>

        {s.status !== "tested" && <NextStep s={s} person={person} files={s.status === "waiting" ? (await listFiles(db, s.id)).filter((x) => x.active) : []} />}

        <Ask refName={ref} questions={d.questions ?? []} left={questionsLeft(s)} perFile={questionLimits.perFile} allowed={canAsk(person)} />

        <section className="panel">
          <h2>What the files say</h2>
          <p className="hint">Choose any underlined value to see it in the original file.</p>
          <dl className="grid">{f.business.map((x) => <div key={x.path}><dt>{x.label}</dt><dd><Value field={x} />{x.path === "industry" && f.industryClass !== "other" && x.raw.toLowerCase() !== f.industryClass && <small>Treated as {f.industryClass}</small>}</dd></div>)}</dl>
          <h3>Locations</h3>
          <ul className="places">
            {f.locations.map((l) => (
              <li key={l.id}>
                <p className="place-name"><Value field={l.address} />, <Value field={l.state} /></p>
                <dl className="grid">{l.values.map((c, i) => <div key={c.path}><dt>{f.columns[i]}</dt><dd><Value field={c} /></dd></div>)}<div><dt>Total</dt><dd>{l.total === null ? "Unknown" : usd(l.total)}</dd></div>{l.details.map((x) => <div key={x.label}><dt>{x.label}</dt><dd><Value field={x.field} /></dd></div>)}</dl>
              </li>
            ))}
          </ul>
          <h3>Claims</h3>
          {!f.claims ? <p className="bad">No claims history was sent.</p> : (
            <>
              <p>As of <Value field={f.claims.asOf} /></p>
              {f.claims.losses.length === 0 ? <p>No claims reported.</p> : (
                <table className="facts small"><thead><tr><th>Date</th><th className="num">Amount</th></tr></thead><tbody>{f.claims.losses.map((x) => <tr key={x.date.path}><td><Value field={x.date} /></td><td className="num"><Value field={x.amount} /></td></tr>)}</tbody></table>
              )}
            </>
          )}
          {f.comments.length > 0 && <><h3>What the broker says</h3><ul className="comments">{f.comments.map((c) => <li key={c.field.path}><Value field={c.field} /></li>)}</ul></>}
          <p className="hint">Read by AI ({d.readRun!.model}){d.readRun!.reused && ", using a saved reading of these same files"}.</p>
          {checking && readAgainForm}
        </section>
      </Review>
    </>
  );
}

/** Where the submission is on its way to a decision. */
function Steps({ s }: { s: Submission }) {
  const over = s.status === "quoted" || s.status === "declined" || s.status === "tested";
  const now = s.status === "ready" || s.status === "tested" ? 2 : over ? 3 : s.data.extraction ? 1 : 0;
  const names = s.status === "tested" ? ["Read", "Check", "Test file"] : ["Read", s.status === "waiting" ? "Waiting for broker" : "Check", "Decide", over ? statusNames[s.status] : "Done"];
  return <ol className="steps" aria-label="Progress">{names.map((n, i) => <li key={n} className={i < now ? "past" : i === now ? "now" : ""} aria-current={i === now ? "step" : undefined}>{n}</li>)}</ol>;
}

/** Old and new values after a broker's reply, so nobody has to compare two files by eye. */
function WhatChanged({ s, fields }: { s: Submission; fields: Field[] }) {
  const { items, results } = s.data.changes!;
  const extra = items.filter((x) => !x.asked).length;
  return (
    <section className="panel changed" id="changes">
      <h2>What the broker&apos;s reply changed</h2>
      {items.length === 0 ? <p className="bad">Nothing. The values are the same as before.</p> : (
        <ul className="diff">
          {[...items].sort((a, b) => Number(a.asked) - Number(b.asked)).map((x, i) => {
            const field = fields.find((f) => f.path === x.path);
            return (
              <li key={i} className={x.asked ? "" : "unasked"}>
                <span className="diff-label">{x.label}{!x.asked && <small>We did not ask about this</small>}</span>
                <span className="diff-values"><del>{x.before}</del><span aria-hidden>→</span><span className="sr">changed to</span>{field?.source ? <Value field={x.label === "Claims history" ? { ...field, display: x.after } : field} /> : <ins>{x.after}</ins>}</span>
              </li>
            );
          })}
        </ul>
      )}
      {extra > 0 && <p className="warn-box">The broker changed {extra} value{extra > 1 ? "s" : ""} we did not ask about. Check {extra > 1 ? "them" : "it"} before going on.</p>}
      {results.length > 0 && <dl className="pair">{results.map((x) => <div key={x.label}><dt>{x.label}</dt><dd>{x.before} → <strong>{x.after}</strong></dd></div>)}</dl>}
    </section>
  );
}

function Reminder({ s }: { s: Submission }) {
  const d = s.data;
  const { on, due } = reminderDue(d);
  const draft = draftReminder(d);
  const form = (
    <ActionForm key={d.reminders?.length ?? 0} action={sendReminder} hidden={{ ref: s.ref }} button="Approve and send reminder" busy="Sending…" kind={due ? "primary" : "plain"}>
      <label>Subject<input name="subject" defaultValue={draft.subject} required /></label>
      <label>Message<textarea name="body" rows={11} defaultValue={draft.body} required /></label>
    </ActionForm>
  );
  return (
    <div className="reminder">
      {d.reminders?.map((r, i) => <p key={r.at} className="ok">Reminder {i + 1} sent by {r.by}, {moment(r.at)}</p>)}
      {due ? <><h3>Reminder due</h3><p>{d.broker.contact || "The broker"} has not replied for two working days.</p>{form}</>
        : <details><summary>Send a reminder early</summary><p className="hint">The next one is due {day(on)}, after two working days without a reply.</p>{form}</details>}
    </div>
  );
}

function Findings({ s, checking }: { s: Submission; checking: boolean }) {
  const { assessment: a, duplicates, duplicateChecked } = s.data;
  const where = (id?: string) => (id ? ` (location ${id})` : "");
  const groups = [["Missing", a!.missing], ["Does not match", a!.conflicts], ["Outside the guide", a!.exceptions]] as const;
  if (groups.every(([, x]) => !x.length) && !duplicates.length) return <section className="panel clear"><p>Nothing is missing, nothing conflicts, and everything is within the guide.</p></section>;
  return (
    <section className="panel findings">
      {groups.map(([title, list]) => list.length > 0 && <div key={title}><h2>{title}</h2><ul>{list.map((x) => <li key={x.rule + x.locationId}>{x.message}{where(x.locationId)}</li>)}</ul></div>)}
      {duplicates.length > 0 && (
        <div>
          <h2>Possible duplicate</h2>
          <ul>{duplicates.map((x) => <li key={x.ref}><Link href={`/s/${x.ref}`}>{x.name}, {x.ref}</Link>. {x.why}.</li>)}</ul>
          {duplicateChecked ? <p className="ok">{duplicateChecked.by}: {duplicateChecked.note}</p> : checking && (
            <ActionForm action={saveDuplicateCheck} hidden={{ ref: s.ref }} button="Save" kind="plain"><label>What did you find?<input name="note" required /></label><p className="hint">Do not tell either broker about the other.</p></ActionForm>
          )}
        </div>
      )}
    </section>
  );
}

function NextStep({ s, person, files }: { s: Submission; person: Person; files: { id: string; name: string }[] }) {
  const d = s.data;
  const a = d.assessment!;
  const last = d.decisions.at(-1);
  const history = d.decisions.length > 0 && (
    <ol className="decisions">{d.decisions.map((x) => <li key={x.at}><strong>{x.action === "refer" ? `Referred to ${x.referredTo}` : x.action === "quote" ? "Quote" : "Decline"}</strong> by {x.by}, {x.role}, {moment(x.at)}<br />{x.reason}. {x.note}{x.override && <><br />Why it differs from the recommendation: {x.override}</>}</li>)}</ol>
  );

  if (s.status === "tested") {
    const { truth, shown } = d.planted!;
    const { caught, by, at } = d.testResult!;
    return (
      <section className="panel next">
        <h2>This was a test file</h2>
        <p className={caught ? "ok" : "bad"}>{caught ? `${by} caught the mistake` : `${by} sent it on without noticing the mistake`}, {moment(at)}.</p>
        <p>The file says {String(truth.value)}. We changed the agent&apos;s copy to {String(shown.value)}, a real number from the next column, so no automatic check could catch it. Only a person who looked would.</p>
        <p className="hint">The business is made up. The file stops here, with no policy record and nothing sent to an underwriter. <Link href="/performance#tests">See how test files are going</Link>.</p>
      </section>
    );
  }
  if (s.status === "review") {
    if (person.job !== "assistant") return <section className="panel next"><h2>Next step</h2><p>An assistant is still checking this submission.</p></section>;
    const stops = blockers(s);
    const ask = a.missing.length + a.conflicts.length > 0;
    return (
      <section className="panel next">
        <h2>{ask ? "Ask the broker" : "Send to an underwriter"}</h2>
        {ask ? (
          <ActionForm key={d.brief!.brokerEmail?.body} action={sendRequest} hidden={{ ref: s.ref }} button="Approve and send" busy="Sending…">
            <p className="hint">To {d.broker.contact || "the broker"}. Nothing is sent until you approve it. In this demo, no real email goes out.</p>
            <label>Subject<input name="subject" defaultValue={d.brief!.brokerEmail?.subject} required /></label>
            <label>Message<textarea name="body" rows={9} defaultValue={d.brief!.brokerEmail?.body} required /></label>
          </ActionForm>
        ) : stops.length ? <><p>Before you can send it:</p><ul>{stops.map((x) => <li key={x}>{x}</li>)}</ul></> : (
          <ActionForm action={sendToUnderwriter} hidden={{ ref: s.ref }} button="Send to an underwriter" busy="Sending…"><p>This creates the policy system record and assigns the file to {a.requiredRole === "cuo" ? "the" : a.requiredRole === "senior" ? "a" : "an"} {roleNames[a.requiredRole!]}.</p></ActionForm>
        )}
      </section>
    );
  }
  if (s.status === "waiting")
    return (
      <section className="panel next">
        <h2>Waiting for the broker</h2>
        <p>{d.requestSent!.by} sent this request, {moment(d.requestSent!.at)}.</p>
        <blockquote><strong>{d.requestSent!.subject}</strong>{"\n\n"}{d.requestSent!.body}</blockquote>
        <Reminder s={s} />
        {hasSampleReply(s) && <ActionForm action={sampleReply} hidden={{ ref: s.ref }} button="Receive the broker's sample reply" busy="Receiving…" />}
        <details><summary>Add a reply yourself</summary>
          <ActionForm action={uploadReply} hidden={{ ref: s.ref }} button="Add files" busy="Adding…" kind="plain">
            <label>Files (PDF, XLSX, TXT, JPG or PNG)<input type="file" name="files" multiple accept=".pdf,.xlsx,.txt,.jpg,.jpeg,.png" required /></label>
            <label>If it is one file, it replaces<select name="replaces"><option value="">Nothing, it is new</option>{files.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
            <p className="hint">Use made-up information only.</p>
          </ActionForm>
        </details>
      </section>
    );

  const rank = deciderRank(person.job);
  const owner = personById(d.assigneeId)!;
  const changing = s.status !== "ready";
  const form = rank >= 0 && rank >= deciderRank(owner.job) && (
    <DecisionForm key={d.decisions.length} action={decide} changing={changing} options={{
      refName: s.ref, reasons,
      quoteBlocked: canQuote(person.job as never, a) ? null : `You cannot quote this. It needs ${a.requiredRole === "cuo" ? "the Chief Underwriting Officer" : "a senior underwriter or above"}.`,
      against: { quote: goesAgainst(s, person, "quote"), decline: goesAgainst(s, person, "decline"), refer: goesAgainst(s, person, "refer") },
      seniors: people.filter((p) => deciderRank(p.job) > rank).map((p) => ({ id: p.id, label: `${p.name}, ${p.title}` })),
    }} />
  );
  return (
    <section className="panel next">
      <h2>{changing ? "Decision" : `With ${owner.name}, ${owner.title}`}</h2>
      {history}
      {!changing && (form || <p>{rank >= 0 ? `This file needs a ${owner.title.toLowerCase()} or above.` : `${owner.name} will decide.`}</p>)}
      {changing && form && <details><summary>Change this decision</summary><p className="hint">The first decision stays in the record.</p>{form}</details>}
      <p className="hint">Policy system record {d.policyRecord}{last ? "" : ". The insured value was checked by an assistant."}</p>
    </section>
  );
}
