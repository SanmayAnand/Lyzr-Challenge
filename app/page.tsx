import Link from "next/link";
import { deciderRank, personById } from "@/lib/people";
import { getSession, getSubmissions } from "@/lib/session";
import { statusNames, type Submission } from "@/lib/store";
import { day, usd } from "@/lib/view";
import { blockers } from "@/lib/workflow";

function nextStep(s: Submission) {
  const a = s.data.assessment;
  if (s.status === "review") {
    const stops = blockers(s);
    return stops[0] ? stops[0] + (stops.length > 1 ? `, and ${stops.length - 1} more` : "") : "Ready to send";
  }
  if (s.status === "waiting") return "Request sent";
  if (s.status === "ready" && a) return a.recommendation === "refer" ? `${a.exceptions.length} guide exception${a.exceptions.length === 1 ? "" : "s"}` : "Within the guide";
  if (s.status === "failed") return "Read again or ask for new files";
  return s.data.decisions.at(-1)?.reason ?? statusNames[s.status];
}

function List({ title, note, items, empty }: { title: string; note?: string; items: Submission[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section className="list">
      <h2>{title} <span className="count">{items.length}</span></h2>
      {note && <p className="hint">{note}</p>}
      {items.length === 0 ? <p className="empty">{empty}</p> : (
        <div className="scroll">
          <table className="queue">
            <thead><tr><th>Business</th><th className="num">Insured value</th><th>What it needs</th><th>With</th><th>Received</th></tr></thead>
            <tbody>
              {items.map((s) => {
                const a = s.data.assessment;
                return (
                  <tr key={s.id}>
                    <td><Link href={`/s/${s.ref}`}>{s.data.facts?.businessName ?? s.data.title}</Link><small>{s.ref}{s.data.broker.firm && `, ${s.data.broker.firm}`}</small></td>
                    <td className="num">{a ? (a.tiv !== null ? usd(a.tiv) : <span className="bad">Not agreed</span>) : "–"}</td>
                    <td>{nextStep(s)}{s.data.duplicates.length > 0 && !s.data.duplicateChecked && s.status === "review" && !/duplicate/.test(nextStep(s)) && <small className="bad">Possible duplicate</small>}</td>
                    <td>{personById(s.data.assigneeId)?.name ?? (s.status === "waiting" ? s.data.broker.contact : "Assistants")}</td>
                    <td>{day(s.receivedDate)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default async function Queue() {
  const { person } = await getSession();
  const all = await getSubmissions();
  const by = (...status: string[]) => all.filter((s) => status.includes(s.status));
  const review = by("review", "failed", "queued");
  const complete = review.filter((s) => s.data.assessment && s.data.assessment.recommendation !== "hold");
  const incomplete = review.filter((s) => !complete.includes(s));
  const ready = by("ready");
  const mine = ready.filter((s) => s.data.assigneeId === person.id);
  const assistant = person.job === "assistant";
  const decider = deciderRank(person.job) >= 0;
  return (
    <>
      <div className="page-head">
        <h1>{assistant ? "Submissions to check" : decider ? "Files for your decision" : "All submissions"}</h1>
        {assistant && <Link className="button" href="/new">Add a submission</Link>}
      </div>
      {decider && <List title="With you" items={mine} empty={ready.length ? "Nothing is waiting for you." : "Nothing is waiting for you yet. An assistant has to check a submission first. To try that, choose Maya Okafor under “Working as”."} />}
      {!assistant && <List title={decider ? "With other underwriters" : "Ready for a decision"} items={decider ? ready.filter((s) => !mine.includes(s)) : ready} />}
      <List title="Complete" note={assistant ? "These come first, so brokers can get an answer the same day." : undefined} items={complete} empty={assistant ? "No complete submissions to check." : undefined} />
      <List title="Something is missing" note={assistant ? "A request to the broker is already drafted for each one." : undefined} items={incomplete} />
      <List title="Waiting for the broker" items={by("waiting")} />
      {assistant && <List title="With underwriters" items={ready} />}
      <List title="Decided" items={by("quoted", "declined")} />
    </>
  );
}
