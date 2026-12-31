"use client";
import { useActionState, useState, type ReactNode } from "react";
import type { Result } from "@/lib/actions";

type Action = (state: Result, form: FormData) => Promise<Result>;

/** A form that shows what happened, right where the person clicked. */
export function ActionForm({ action, children, button, busy = "Saving…", kind = "primary", hidden = {}, className = "" }: {
  action: Action; children?: ReactNode; button: string; busy?: string; kind?: "primary" | "plain"; hidden?: Record<string, string>; className?: string;
}) {
  const [state, run, pending] = useActionState(action, {});
  return (
    <form action={run} className={`form ${className}`}>
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <div className="form-end">
        <button className={kind} disabled={pending}>{pending ? busy : button}</button>
        <span role="status" className={state.error ? "error" : "ok"}>{pending ? "" : (state.error ?? state.done ?? "")}</span>
      </div>
    </form>
  );
}

export type DecisionOptions = {
  refName: string;
  quoteBlocked: string | null;
  against: Record<string, boolean>;
  reasons: Record<string, string[]>;
  seniors: { id: string; label: string }[];
};
const names: Record<string, string> = { quote: "Quote", decline: "Decline", refer: "Refer" };

export function DecisionForm({ action, options, changing }: { action: Action; options: DecisionOptions; changing: boolean }) {
  const [choice, setChoice] = useState("");
  const available = ["quote", "decline", ...(options.seniors.length ? ["refer"] : [])];
  return (
    <ActionForm action={action} hidden={{ ref: options.refName }} button={choice ? `Record: ${names[choice].toLowerCase()}` : "Record decision"} busy="Recording…">
      <fieldset className="choices">
        <legend>{changing ? "New decision" : "Your decision"}</legend>
        {available.map((c) => (
          <label key={c} className={choice === c ? "choice on" : "choice"}>
            <input type="radio" name="action" value={c} required checked={choice === c} disabled={c === "quote" && Boolean(options.quoteBlocked)} onChange={() => setChoice(c)} />
            {names[c]}
          </label>
        ))}
      </fieldset>
      {options.quoteBlocked && <p className="hint">{options.quoteBlocked}</p>}
      {choice && (
        <>
          {choice === "refer" && (
            <label>Refer to<select name="referTo" required defaultValue={options.seniors[0]?.id}>{options.seniors.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
          )}
          <label>Reason<select key={choice} name="reason" required defaultValue=""><option value="" disabled>Choose a reason</option>{options.reasons[choice].map((r) => <option key={r}>{r}</option>)}</select></label>
          <label>Note for the record<textarea name="note" rows={3} required minLength={10} /></label>
          {options.against[choice] && <label className="warn-box">This goes against the recommendation. Explain why.<textarea name="override" rows={2} required minLength={10} /></label>}
        </>
      )}
    </ActionForm>
  );
}
