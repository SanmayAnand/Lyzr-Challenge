import Link from "next/link";
import { TourOffer } from "@/components/tour";
import { deciderRank, personById } from "@/lib/people";
import { byAge, byUrgency, LEFT_WAITING_DAYS, leftWaiting, waitedText, type Urgency } from "@/lib/priority";
import { reminderDue } from "@/lib/reminders";
import { getSession, getSubmissions } from "@/lib/session";
import type { Submission } from "@/lib/store";
import { day, usd } from "@/lib/view";
import { blockers } from "@/lib/workflow";

function need(s: Submission): { text: string; tone?: "bad" | "ok" } {
  const a = s.data.assessment;
  const last = s.data.decisions.at(-1);
  switch (s.status) {
    case "queued": return { text: "Being read" };
    case "failed": return { text: "The files could not be read", tone: "bad" };
    case "review": {
      if (a!.conflicts.length) return { text: "Insured values disagree", tone: "bad" };
      if (a!.missing.length) return { text: a!.missing.length === 1 ? a!.missing[0].message : `${a!.missing.length} details missing`, tone: "bad" };
      if (s.data.duplicates.length && !s.data.duplicateChecked) return { text: "Possible duplicate", tone: "bad" };
      return blockers(s).length ? { text: "Check the insured value" } : { text: "Ready to send", tone: "ok" };
    }
    case "waiting": return reminderDue(s.data).due ? { text: "Reminder due", tone: "bad" } : { text: `Asked ${s.data.broker.contact || "the broker"}` };
    case "ready": return a!.exceptions.length ? { text: `${a!.exceptions.length} guide exception${a!.exceptions.length > 1 ? "s" : ""}`, tone: "bad" } : { text: "Within the guide", tone: "ok" };
    case "tested": return s.data.testResult!.caught ? { text: "Test file: mistake caught", tone: "ok" } : { text: "Test file: mistake missed", tone: "bad" };
    default: return { text: `${last!.action === "quote" ? "Quoted" : "Declined"} by ${last!.by}`, tone: last!.action === "quote" ? "ok" : undefined };
  }
}

function Row({ s, urgency }: { s: Submission; urgency: Urgency | null }) {
  const a = s.data.assessment;
  const n = need(s);
  const owner = s.status === "ready" ? personById(s.data.assigneeId)?.name : null;
  return (
    <li>
      <Link href={`/s/${s.ref}`} className="row">
        <span className="who"><strong>{s.data.facts?.businessName ?? s.data.title}</strong><small>{s.ref}{s.data.broker.firm && `, ${s.data.broker.firm}`}</small></span>
        <span className={`what ${n.tone ?? ""}`}>{n.text}{owner && <small>With {owner}</small>}</span>
        <span className="amount">{a?.tiv ? usd(a.tiv) : a ? "Not agreed" : ""}</span>
        <span className="when">{urgency ? <><span>{urgency.starts}</span><small className={urgency.waited >= LEFT_WAITING_DAYS && a?.recommendation === "hold" ? "bad" : ""}>{waitedText(urgency.waited)}</small></> : <small>Received {day(s.receivedDate).replace(/, \d+$/, "")}</small>}</span>
      </Link>
    </li>
  );
}

export default async function Queue({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { person } = await getSession();
  const all = await getSubmissions();
  const by = (...status: string[]) => all.filter((s) => status.includes(s.status));
  const checking = by("review", "failed", "queued");
  const complete = checking.filter((s) => s.data.assessment && s.data.assessment.recommendation !== "hold");
  const ready = by("ready");
  const mine = ready.filter((s) => s.data.assigneeId === person.id);
  const late = leftWaiting(all);
  const decider = deciderRank(person.job) >= 0;

  const stages = [
    ...(decider ? [{ id: "mine", name: "With you", items: mine, empty: "Nothing is waiting for you. An assistant has to check a submission first. To do that yourself, choose Maya Okafor under “Working as”." }] : []),
    { id: "complete", name: "Complete", items: complete, empty: "No complete submissions to check." },
    { id: "missing", name: "Incomplete", items: checking.filter((s) => !complete.includes(s)), empty: "Nothing is incomplete." },
    { id: "waiting", name: "Waiting for broker", items: by("waiting"), empty: "No brokers have been asked for anything." },
    { id: "ready", name: decider ? "Other underwriters" : "With underwriters", items: ready.filter((s) => !decider || !mine.includes(s)), empty: "Nothing here yet." },
    { id: "decided", name: "Decided", items: by("quoted", "declined", "tested"), empty: "No decisions yet." },
  ];
  const asked = (await searchParams).show;
  const stage = stages.find((x) => x.id === asked) ?? stages[0];
  const lead = decider
    ? mine.length ? `${mine.length} ${mine.length === 1 ? "file is" : "files are"} ready for your decision.` : "No files are waiting for your decision."
    : person.job === "compliance" ? "Every submission, wherever it is in the process."
    : complete.length ? `${complete.length} ${complete.length === 1 ? "submission is" : "submissions are"} complete and can get an answer today.` : "Every complete submission has been checked.";
  return (
    <>
      <div className="page-head">
        <div><h1>{person.job === "assistant" ? "Submissions" : decider ? "Your decisions" : "All submissions"}</h1><p className="lead">{lead}</p>{late.length > 0 && <p className="late"><Link href="/?show=missing">{late.length} incomplete {late.length === 1 ? "file has" : "files have"} waited {LEFT_WAITING_DAYS} working days or more</Link> and nobody has asked the broker yet.</p>}</div>
        {person.job === "assistant" && <Link className="button" href="/new">Add a submission</Link>}
      </div>
      <TourOffer />
      <section className="sheet-panel queue">
        <div className="stages" role="navigation" aria-label="Stages">
          {stages.map((x) => <Link key={x.id} href={`/?show=${x.id}`} scroll={false} aria-current={x === stage ? "true" : undefined}>{x.name}<span>{x.items.length}</span></Link>)}
        </div>
        {stage.items.length ? (
          <>
            {stage.id !== "decided" && stage.items.length > 1 && <p className="order hint">{stage.id === "missing" ? "Longest waiting first, so older files are not left behind." : "Most urgent first, by start date, time waiting and insured value. The broker never changes the order."}</p>}
            <ul className="rows">{stage.id === "decided" ? stage.items.map((s) => <Row key={s.id} s={s} urgency={null} />) : (stage.id === "missing" ? byAge : byUrgency)(stage.items).map(({ s, u }) => <Row key={s.id} s={s} urgency={u} />)}</ul>
          </>
        ) : <p className="empty">{stage.empty}</p>}
      </section>
    </>
  );
}
