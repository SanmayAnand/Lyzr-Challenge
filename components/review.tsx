"use client";
import { createContext, useContext, useState, type ReactNode } from "react";
import { confirm, correct } from "@/lib/actions";
import { place, type DocView, type Field, type Source } from "@/lib/view";
import { ActionForm } from "./forms";
import { SourceViewer } from "./source-viewer";

const Selection = createContext<{ path: string | null; pick: (f: Field) => void }>({ path: null, pick: () => {} });

/** A figure that leads back to its source when clicked. */
export function Value({ field, big = false }: { field: Field; big?: boolean }) {
  const { path, pick } = useContext(Selection);
  return (
    <button type="button" className={`value ${field.state}${big ? " big" : ""}`} aria-pressed={path === field.path} onClick={() => pick(field)}
      title={field.source ? `From ${place(field.source)}` : "Not found in the files"}>
      {field.display}
      {field.state === "check" && <span className="tag">Check</span>}
      {(field.state === "corrected" || field.state === "confirmed") && <span className="tag done">{field.state === "corrected" ? "Corrected" : "Confirmed"}</span>}
    </button>
  );
}

function Selected({ field, canEdit, refName, scanned }: { field: Field; canEdit: boolean; refName: string; scanned: boolean }) {
  const says = {
    matched: scanned ? "Two separate readings of this scan agree." : "Found in the file at this spot.",
    check: field.path === "scheduleUnit" ? "Every amount in the schedule is multiplied by 1,000, so a person must confirm it."
      : scanned ? "Two separate readings of this scan do not agree. A person needs to look at it."
      : "This does not match its source word for word. A person needs to check it.",
    missing: "Not found in any file. If you can see it, type it here. Otherwise ask the broker.",
    corrected: `Corrected by ${field.by}. The agent read: ${field.original}.`,
    confirmed: `Confirmed by ${field.by}: ${field.note}`,
  }[field.state];
  const editable = canEdit && !/^(brokerComments|questions)/.test(field.path) && field.path !== "scheduleUnit";
  return (
    <div className="selected">
      <h2>{field.label}</h2>
      <p className="selected-value">{field.display}</p>
      <p>{says}</p>
      {field.source && <p className="hint">{place(field.source)}</p>}
      {canEdit && field.state === "check" && !field.path.startsWith("brokerComments") && (
        <ActionForm key={`c${field.path}`} action={confirm} hidden={{ ref: refName, path: field.path }} button="Confirm it is right">
          <label>How did you check it?<input name="note" required /></label>
        </ActionForm>
      )}
      {editable && (
        <details key={`e${field.path}`} open={field.state === "missing"}>
          <summary>{field.state === "missing" ? "Fill it in" : "Fix a misread value"}</summary>
          <ActionForm action={correct} hidden={{ ref: refName, path: field.path }} button="Save" kind="plain">
            <label>What the file says{/(Date|date|asOf)$/.test(field.path) ? " (YYYY-MM-DD)" : ""}<input name="value" defaultValue={field.raw} required /></label>
            <label>{scanned ? "Where on the scan did you see it?" : "Note (optional)"}<input name="note" /></label>
          </ActionForm>
        </details>
      )}
    </div>
  );
}

export function Review({ children, docs, fields, canEdit, refName, first }: { children: ReactNode; docs: DocView[]; fields: Field[]; canEdit: boolean; refName: string; first: string }) {
  const [path, setPath] = useState<string | null>(first);
  const [opened, setOpened] = useState<Source | null>(null);
  const field = fields.find((f) => f.path === path) ?? null;
  const scanned = Boolean(docs.find((d) => d.name === field?.source?.file)?.passages.some((p) => p.words));
  const pick = (f: Field) => {
    setPath(f.path);
    setOpened(null);
    if (window.matchMedia("(max-width: 1000px)").matches) document.getElementById("source")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <Selection.Provider value={{ path, pick }}>
      <div className="split">
        <div className="main">{children}</div>
        <aside id="source" className="source" aria-label="Source document">
          {field && <Selected field={field} canEdit={canEdit} refName={refName} scanned={scanned} />}
          <SourceViewer docs={docs} source={opened ?? field?.source ?? null} onOpen={(s) => { setOpened(s); setPath(null); }} />
        </aside>
      </div>
    </Selection.Provider>
  );
}
