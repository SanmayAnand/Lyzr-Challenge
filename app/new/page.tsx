import type { Metadata } from "next";
import { ActionForm } from "@/components/forms";
import { tryMessy, upload } from "@/lib/actions";
import { samples } from "@/samples/submissions";

export const metadata: Metadata = { title: "New submission" };

export default function New() {
  return (
    <>
      <div className="page-head"><div><h1>New submission</h1><p className="lead">The agents read the files and prepare them for an assistant to check.</p></div></div>
      <div className="two">
        <section className="panel">
          <h2>Upload a broker&apos;s files</h2>
          <p>Add the email, application, schedule and claims history together.</p>
          <ActionForm action={upload} button="Add submission" busy="Uploading…">
            <label>Files (PDF, XLSX or TXT, up to 4 MB in total)<input type="file" name="files" multiple accept=".pdf,.xlsx,.txt" required /></label>
            <label>Broker&apos;s company (optional)<input name="firm" maxLength={100} /></label>
            <label>Broker&apos;s name (optional)<input name="contact" maxLength={100} /></label>
          </ActionForm>
          <p className="warn-box">Use made-up information only. This demo runs on Google&apos;s free AI service, where people at Google may read what is sent.</p>
        </section>
        <section className="panel">
          <h2>Or try a difficult one</h2>
          <p>These use layouts the queue&apos;s samples do not have.</p>
          <ul className="try">{samples.filter((s) => s.messy).map((s) => (
            <li key={s.id}><ActionForm action={tryMessy} hidden={{ sample: s.id }} button={`Add ${s.facts.businessName}`} busy="Adding…" kind="plain"><p>{s.title}.</p></ActionForm></li>
          ))}</ul>
        </section>
      </div>
    </>
  );
}
