"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ActionForm } from "@/components/forms";
import { addExtra } from "@/lib/actions";

const FILE = "/s/TF-1004";
const status = (...names: string[]) => names.map((n) => `[data-status="${n}"]`).join(",");
const decided = status("quoted", "declined");
/** `done` is something on the page that shows the visitor has finished the step, so the tour moves on by itself. */
type Step = { title: string; text: string; path: string; target: string; done?: string; left?: true };
const steps: Step[] = [
  { path: FILE, target: ".tiv", left: true, title: "Two files disagree", text: "The application and the schedule give different insured values, so nobody can quote yet. Choose the underlined $9,600,000 to see where it came from." },
  { path: FILE, target: ".next", title: "Ask the broker", text: "The agent drafted this request. Nothing goes out until a person approves it. Read it, then choose Approve and send.", done: `${status("waiting", "ready")},${decided},[data-changed]` },
  { path: FILE, target: ".next", title: "The broker replies", text: "Choose Receive the broker's sample reply. The agent reads the new application.", done: "[data-changed]" },
  { path: FILE, target: ".changed", title: "See what changed", text: "Old and new values side by side. At $11,350,000 an ordinary underwriter can no longer quote this. It needs a senior." },
  { path: FILE, target: ".tiv, .next", title: "Confirm and hand over", text: "Choose I have checked this value, then Send to an underwriter.", done: `${status("ready")},${decided}` },
  { path: FILE, target: ".person-now", title: "Become the underwriter", text: "The file is with Anita Rao. Open Working as at the top and choose Anita.", done: `.person-now[data-person="anita"],${decided}` },
  { path: FILE, target: ".next", title: "Make the decision", text: "A person always decides. Choose Quote or Decline, give a reason and a short note, and record it.", done: decided },
  { path: `${FILE}/record`, target: ".trail", title: "The record", text: "Every step is here: what was known, what was recommended, who decided and why. Entries cannot be changed. Now try a hard one yourself: a rough fax, where the agent still finds the $12,480,000 insured value." },
];

const read = () => { const v = localStorage.getItem("tour"); return v === null ? null : Number(v); };

/** Starts the tour from any page. */
export function TourButton({ children, kind = "plain" }: { children: string; kind?: "plain" | "link" }) {
  return <button type="button" className={kind} onClick={() => { localStorage.setItem("tour", "0"); window.dispatchEvent(new Event("tour")); }}>{children}</button>;
}

/** Shown to new visitors on the queue until they take or dismiss the tour. */
export function TourOffer() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const check = () => setShow(localStorage.getItem("tour") === null);
    check();
    window.addEventListener("tour", check);
    return () => window.removeEventListener("tour", check);
  }, []);
  if (!show) return null;
  return (
    <section className="offer" aria-label="Guided tour">
      <p><strong>New here?</strong> Follow one submission from the broker&apos;s email to a recorded decision. It takes about two minutes.</p>
      <div><TourButton>Start the tour</TourButton><button type="button" className="link" onClick={() => { localStorage.setItem("tour", "-1"); window.dispatchEvent(new Event("tour")); }}>No thanks</button></div>
    </section>
  );
}

export function Tour() {
  const router = useRouter();
  const path = usePathname();
  const [at, setAt] = useState(-1);
  const step = steps[at] as Step | undefined;

  const go = (n: number) => { localStorage.setItem("tour", String(n)); setAt(n); };

  useEffect(() => {
    const sync = () => setAt(read() ?? -1);
    sync();
    window.addEventListener("tour", sync);
    return () => window.removeEventListener("tour", sync);
  }, []);

  // Bring the step's page and place into view.
  useEffect(() => {
    if (!step) return;
    if (path !== step.path) return router.push(step.path);
    const timer = setTimeout(() => document.querySelector(step.target)?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 400);
    return () => clearTimeout(timer);
    // Only when the step changes. A visitor may look around in between.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at]);

  useEffect(() => {
    if (!step?.done) return;
    const timer = setInterval(() => { if (document.querySelector(step.done!)) go(at + 1); }, 400);
    return () => clearInterval(timer);
  }, [at, step]);

  const last = at === steps.length - 1;
  // The tour is over once the visitor opens the submission they added from the last step.
  useEffect(() => { if (last && path.startsWith("/s/TF-2")) go(-1); }, [last, path]);

  if (!step) return null;
  return (
    <>
      <style>{`:is(${step.target}) { box-shadow: 0 0 0 3px var(--orange) !important; border-radius: 12px; }`}</style>
      <aside className={step.left ? "tour left" : "tour"} aria-label="Guided tour">
        <p className="tour-count">Step {at + 1} of {steps.length}</p>
        <div aria-live="polite"><h2>{step.title}</h2><p>{step.text}</p></div>
        <div className="tour-end">
          {path !== step.path ? <button type="button" className="primary" onClick={() => router.push(step.path)}>Go to this step</button>
            : last ? <><ActionForm action={addExtra} hidden={{ sample: "TF-1014" }} button="Try the rough fax" busy="Adding…" /><button type="button" className="link" onClick={() => go(-1)}>Finish</button></>
            : !step.done && <button type="button" className="primary" onClick={() => go(at + 1)}>Next</button>}
          {at > 0 && !last && !step.done && <button type="button" className="link" onClick={() => go(at - 1)}>Back</button>}
          {!last && <button type="button" className="link" onClick={() => go(-1)}>End tour</button>}
        </div>
      </aside>
    </>
  );
}
