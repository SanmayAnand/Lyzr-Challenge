import type { Question } from "@/lib/store";
import { moment, place, type Field } from "@/lib/view";
import { ask } from "@/lib/actions";
import { ActionForm } from "./forms";
import { Value } from "./review";

/** Sources of answers, shaped like any other value so a click opens the file at the right place. */
export const answerFields = (questions: Question[]): Field[] =>
  questions.flatMap((q, i) => (q.old ? [] : q.sources.map((x, n) => ({ path: `questions.${i}.${n}`, label: "Source of an answer", display: x.quote, raw: x.quote, source: x, state: "matched" as const }))));

export function Ask({ refName, questions, left, perFile, allowed }: { refName: string; questions: Question[]; left: number; perFile: number; allowed: boolean }) {
  if (!allowed && !questions.length) return null;
  const fields = answerFields(questions);
  return (
    <section className="panel ask" id="ask">
      <h2>Ask about this file</h2>
      {questions.length > 0 && (
        <ol className="answers">
          {questions.map((q, i) => (
            <li key={q.at}>
              <p className="asked">{q.question}</p>
              <p>{q.answer}</p>
              {q.warnings.map((w) => <p key={w} className="bad">Check this: {w}</p>)}
              {q.old ? <p className="hint">Answered before the files were last read, so it may be out of date.</p> : q.sources.length > 0 && (
                <ul>{q.sources.map((x, n) => <li key={n}><Value field={fields.find((f) => f.path === `questions.${i}.${n}`)!} /> <small>{place(x)}</small></li>)}</ul>
              )}
              <p className="hint">Asked by {q.by}, {moment(q.at)}. Answered by AI ({q.model}).</p>
            </li>
          ))}
        </ol>
      )}
      {allowed && (left > 0 ? (
        <ActionForm key={questions.length} action={ask} hidden={{ ref: refName }} button="Ask" busy="Reading the files…" kind="plain">
          <label>Your question<input name="question" required minLength={5} maxLength={200} placeholder="Has either building had a fire claim?" /></label>
          <p className="hint">{left} of {perFile} questions left for this file. Answers come only from these files and never change the recommendation.</p>
        </ActionForm>
      ) : <p className="hint">This file has had its {perFile} questions.</p>)}
    </section>
  );
}
