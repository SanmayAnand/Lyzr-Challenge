// Everything a person can do to a submission. Each action checks who is asking, then adds to the audit record.
import { readdir, readFile } from "node:fs/promises";
import { samples } from "../samples/submissions.ts";
import { addEvent, sha256 } from "./audit.ts";
import type { Db } from "./db.ts";
import { isScanned, type InputFile } from "./documents.ts";
import { buildGuide, firstGuide, guideProblem, settingNames, type GuideSettings } from "./guide.ts";
import { approvedGuides, guideInUse } from "./guide-in-use.ts";
import { deciderRank, people, type Person } from "./people.ts";
import { at, applyHuman, findInDocuments, processSubmission, reassess, refreshBrief, type PipelineOptions } from "./pipeline.ts";
import { createRecord } from "./policy-system.ts";
import type { Cited } from "./reader.ts";
import { reminderDue } from "./reminders.ts";
import { canQuote } from "./rules.ts";
import { addFile, getSubmission, insertSubmission, listFiles, listSubmissions, loadDocuments, save, UserError, type Decision, type Submission, type SubmissionData } from "./store.ts";

const now = () => new Date().toISOString();
const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const need: (ok: unknown, message: string) => asserts ok = (ok, message) => {
  if (!ok) throw new UserError(message);
};
const isAssistant = (p: Person) => need(p.job === "assistant", "Only an underwriting assistant can do this.");
const inReview = (s: Submission) => need(s.status === "review", "This submission is not being checked right now.");
const event = (p: Person, type: string, summary: string, detail?: unknown) => ({ actor: p.name, role: p.title, type, summary, detail });

const readFolder = async (dir: string): Promise<InputFile[]> =>
  Promise.all((await readdir(dir)).sort().map(async (name) => ({ name, bytes: new Uint8Array(await readFile(`${dir}/${name}`)) })));

const sampleData = (s: (typeof samples)[number]): SubmissionData => ({ title: s.facts.businessName!, broker: s.broker, sampleId: s.id, human: {}, duplicates: [], decisions: [] });

async function receive(db: Db, workspace: string, ref: string, date: string, data: SubmissionData, files: InputFile[]) {
  const id = await insertSubmission(db, workspace, ref, date, data, files);
  await addEvent(db, workspace, id, { actor: data.broker.contact || "Broker", role: data.broker.firm || "Broker", type: "received", summary: `Submission received with ${files.length} files`, detail: files.map((f) => ({ name: f.name, sha256: sha256(f.bytes) })) });
}

/** Gives a new visitor their own copy of the samples. */
export async function seedWorkspace(db: Db, workspace: string) {
  const existing = await listSubmissions(db, workspace);
  if (existing.length) return;
  for (const s of samples.filter((x) => !x.extra)) {
    try {
      await receive(db, workspace, s.id, s.facts.receivedDate, sampleData(s), await readFolder(`samples/files/${s.id}`));
    } catch (error) {
      if ((error as { code?: string }).code === "23505") return; // Another tab is already doing this.
      throw error;
    }
    await processSubmission(db, (await getSubmission(db, workspace, s.id))!, { allowLive: false });
  }
}

async function nextRef(db: Db, workspace: string) {
  const used = (await listSubmissions(db, workspace)).map((s) => Number(s.ref.slice(3)));
  return `TF-${Math.max(2000, ...used) + 1}`;
}
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });

export async function addExtraSample(db: Db, workspace: string, sampleId: string) {
  const s = samples.find((x) => x.id === sampleId && x.extra);
  need(s, "That sample does not exist.");
  const ref = await nextRef(db, workspace);
  await receive(db, workspace, ref, s.facts.receivedDate, sampleData(s), await readFolder(`samples/files/${s.id}`));
  return ref;
}

const MAX_BYTES = 4_000_000;
function checkFiles(files: InputFile[]) {
  need(files.length > 0, "Choose at least one file.");
  need(files.length <= 8, "Send up to eight files at a time.");
  need(files.reduce((sum, f) => sum + f.bytes.length, 0) <= MAX_BYTES, "The files are too large. Keep the total under 4 MB.");
  need(files.every((f) => /\.(pdf|xlsx|txt|jpe?g|png)$/i.test(f.name)), "Only PDF, XLSX, TXT, JPG and PNG files can be read.");
  need(new Set(files.map((f) => f.name)).size === files.length, "Two files have the same name.");
}

export async function uploadSubmission(db: Db, workspace: string, files: InputFile[], broker: SubmissionData["broker"]) {
  checkFiles(files);
  const ref = await nextRef(db, workspace);
  await receive(db, workspace, ref, today(), { title: "New submission", broker, sampleId: null, human: {}, duplicates: [], decisions: [] }, files);
  return ref;
}

export async function readAgain(db: Db, p: Person, s: Submission) {
  isAssistant(p);
  need(s.status === "review" || s.status === "failed", "This submission cannot be read again now.");
  s.status = "queued";
  s.retryAt = null;
  s.data.readFresh = true;
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "read-again", "Asked for the files to be read again"));
}

/** Values the agent could not tie to a source and nobody has checked yet. */
export const openChecks = (d: SubmissionData) => (d.checks ?? []).filter((c) => !c.verified && !c.path.startsWith("brokerComments") && !d.human[c.path]).map((c) => c.path);

const EDITABLE = /^(businessName|taxId|industry|startDate|statedTiv|claims\.asOf|claims\.losses\.\d+\.(date|amount)|locations\.\d+\.(address|state|construction|yearBuilt|areaSqFt|sprinklered|buildingValue|contentsValue|incomeValue))$/;
const isNumber = (path: string) => /(statedTiv|yearBuilt|areaSqFt|Value|amount)$/.test(path);

export async function correctValue(db: Db, p: Person, s: Submission, path: string, typed: string, note: string, options: PipelineOptions) {
  isAssistant(p);
  inReview(s);
  need(EDITABLE.test(path), "That value cannot be changed.");
  need(typed.trim(), "Type the correct value.");
  const value = isNumber(path) ? Number(typed.replace(/[$,\s]/g, "")) : path.endsWith("sprinklered") ? /^y/i.test(typed) : typed.trim();
  need(typeof value !== "number" || (Number.isFinite(value) && value >= 0), "Type a number.");
  need(!/(startDate|asOf|\.date)$/.test(path) || (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) && !Number.isNaN(Date.parse(String(value)))), "Type the date as YYYY-MM-DD.");
  const from = at(s.data.extraction, path) as Cited | null;
  const documents = await loadDocuments(db, s.id);
  let source = findInDocuments(value, documents, from?.source?.file);
  if (!source) {
    // Our text recognition can misread a scan too, so there a person's own reading counts, if they say where it is.
    const scan = documents.find((d) => d.name === from?.source?.file && isScanned(d)) ?? documents.find(isScanned);
    need(!scan || note.trim().length >= 10, "That value was not recognised in any file. If you can see it on a scanned page, say where in the note.");
    if (scan) source = { file: scan.name, ref: scan.name === from?.source?.file ? from.source.ref : "p1", quote: "" };
  }
  need(source, "That value is not in any of the documents. Only the broker can supply it, so ask for it in the request.");
  s.data.human[path] = { kind: "corrected", by: p.name, at: now(), note: note.trim(), from, to: { value, source } };
  await reassess(db, s);
  if (s.data.tivConfirmed?.value !== s.data.assessment!.tiv) delete s.data.tivConfirmed;
  await refreshBrief(db, s, { ...options, allowLive: false }, 0);
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "corrected", `Corrected ${path} from ${from ? JSON.stringify(from.value) : "blank"} to ${JSON.stringify(value)}`, { path, from, to: { value, source }, note }));
  if (s.data.planted?.path === path && s.data.planted.truth.value === value) await endTest(db, p, s, true);
}

/** A test file stops here. It never gets a policy record and never reaches an underwriter. */
async function endTest(db: Db, p: Person, s: Submission, caught: boolean) {
  const { path, truth, shown } = s.data.planted!;
  s.data.testResult = { caught, by: p.name, at: now() };
  s.status = "tested";
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "test-file", caught ? "This was a test file. The planted mistake was caught" : "This was a test file. The planted mistake was missed", { caught, path, planted: shown, inTheFile: truth }));
}

export async function confirmValue(db: Db, p: Person, s: Submission, path: string, note: string) {
  isAssistant(p);
  inReview(s);
  need(openChecks(s.data).includes(path), "That value does not need checking.");
  need(note.trim(), "Say how you checked it.");
  const from = at(s.data.extraction, path);
  s.data.human[path] = { kind: "confirmed", by: p.name, at: now(), note: note.trim(), from, to: from };
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "confirmed", `Confirmed ${path}`, { path, value: from, note }));
}

export async function confirmTiv(db: Db, p: Person, s: Submission) {
  isAssistant(p);
  inReview(s);
  const tiv = s.data.assessment!.tiv;
  need(tiv !== null, "The insured value is not agreed yet.");
  s.data.tivConfirmed = { by: p.name, at: now(), value: tiv };
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "insured-value", `Confirmed the total insured value of ${usd(tiv)}`));
}

export async function checkDuplicates(db: Db, p: Person, s: Submission, note: string) {
  isAssistant(p);
  inReview(s);
  need(s.data.duplicates.length, "There is no possible duplicate.");
  need(note.trim(), "Say what you found.");
  s.data.duplicateChecked = { by: p.name, at: now(), note: note.trim() };
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "duplicate-checked", `Checked possible duplicate of ${s.data.duplicates.map((d) => d.ref).join(", ")}`, { note }));
}

export async function sendRequest(db: Db, p: Person, s: Submission, subject: string, body: string) {
  isAssistant(p);
  inReview(s);
  const a = s.data.assessment!;
  need(a.missing.length + a.conflicts.length > 0, "Nothing is missing, so there is nothing to ask the broker.");
  need(subject.trim() && body.trim(), "Write a subject and a message.");
  s.data.requestSent = { by: p.name, at: now(), subject: subject.trim(), body: body.trim() };
  s.data.firstResponseAt ??= now();
  s.status = "waiting";
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "request-sent", `Approved and sent a request to ${s.data.broker.contact || "the broker"}`, { ...s.data.requestSent, changedFromDraft: body.trim() !== s.data.brief?.brokerEmail?.body.trim() }));
}

/** Reminders use our own wording, so they cost no AI and cannot add anything new. */
export async function sendReminder(db: Db, p: Person, s: Submission, subject: string, body: string) {
  isAssistant(p);
  need(s.status === "waiting", "This submission is not waiting for the broker.");
  need(subject.trim() && body.trim(), "Write a subject and a message.");
  const early = !reminderDue(s.data).due;
  const sent = { by: p.name, at: now(), subject: subject.trim(), body: body.trim() };
  s.data.reminders = [...(s.data.reminders ?? []), sent];
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "reminder-sent", `Approved and sent reminder ${s.data.reminders.length} to ${s.data.broker.contact || "the broker"}`, { ...sent, early }));
}

export const hasSampleReply = (s: Submission) => Boolean(samples.find((x) => x.id === s.data.sampleId)?.reply);

export async function receiveReply(db: Db, s: Submission, files: InputFile[] | null, replacesId?: string) {
  need(s.status === "waiting", "This submission is not waiting for the broker.");
  if (!files) {
    need(hasSampleReply(s), "There is no sample reply for this submission. Upload one instead.");
    files = await readFolder(`samples/replies/${s.data.sampleId}`);
  }
  checkFiles(files);
  for (const f of files) await addFile(db, s.id, f, files.length === 1 ? replacesId : undefined);
  s.status = "queued";
  s.retryAt = null;
  s.data.beforeReply = { facts: s.data.facts!, assessment: s.data.assessment! };
  delete s.data.reminders;
  await save(db, s);
  await addEvent(db, s.workspace, s.id, { actor: s.data.broker.contact || "Broker", role: s.data.broker.firm || "Broker", type: "reply", summary: `Broker replied with ${files.map((f) => f.name).join(", ")}`, detail: files.map((f) => ({ name: f.name, sha256: sha256(f.bytes) })) });
}

/** What still stops a submission from going to an underwriter. */
export function blockers(s: Submission): string[] {
  const { assessment: a, duplicates, duplicateChecked, tivConfirmed } = s.data;
  if (!a) return ["The files have not been read yet"];
  const open = openChecks(s.data).length;
  return [
    ...(a.missing.length ? [`${a.missing.length} missing item${a.missing.length > 1 ? "s" : ""} to get from the broker`] : []),
    ...(a.conflicts.length ? ["Insured values disagree, so the broker must confirm"] : []),
    ...(open ? [`${open} value${open > 1 ? "s" : ""} to check against the source`] : []),
    ...(duplicates.length && !duplicateChecked ? ["Possible duplicate to check"] : []),
    ...(a.tiv !== null && !a.missing.length && !tivConfirmed ? ["Total insured value to confirm"] : []),
  ];
}

async function pickAssignee(db: Db, s: Submission) {
  const role = s.data.assessment!.requiredRole!;
  const open = (await listSubmissions(db, s.workspace)).filter((x) => x.status === "ready");
  const load = (id: string) => open.filter((x) => x.data.assigneeId === id).length;
  return people.filter((p) => p.job === role).sort((a, b) => load(a.id) - load(b.id))[0];
}

export async function sendToUnderwriter(db: Db, p: Person, s: Submission, options: PipelineOptions) {
  isAssistant(p);
  inReview(s);
  const stops = blockers(s);
  need(!stops.length, `Not ready yet: ${stops.join("; ")}.`);
  if (s.data.planted) return endTest(db, p, s, false);
  if (s.data.writeRun?.model === "none") await refreshBrief(db, s, options, 30_000);
  const f = s.data.facts!;
  s.data.policyRecord ??= await createRecord(db, s.workspace, s.ref, {
    businessName: f.businessName, taxId: f.taxId, industry: f.industry, startDate: f.startDate, totalInsuredValue: s.data.assessment!.tiv, locations: f.locations, claims: f.claims, broker: s.data.broker.firm,
  });
  const to = await pickAssignee(db, s);
  s.data.assigneeId = to.id;
  s.status = "ready";
  await save(db, s);
  await addEvent(db, s.workspace, s.id, event(p, "sent-to-underwriter", `Created policy system record ${s.data.policyRecord} and assigned to ${to.name}`, { policyRecord: s.data.policyRecord, assignee: to.name }));
}

export const reasons: Record<Decision["action"], string[]> = {
  quote: ["Within the guide", "Exception acceptable with controls in place", "Good claims record", "Other"],
  decline: ["Outside the guide", "Claims history", "Building condition or protection", "Insured value or concentration", "Other"],
  refer: ["Guide exception", "Above my authority", "Second opinion needed", "Other"],
};

/** Recommending "refer" is satisfied once someone senior enough decides, so only a real disagreement counts. */
export function goesAgainst(s: Submission, p: Person, action: Decision["action"]) {
  const a = s.data.assessment!;
  if (a.recommendation === "refer") return action === "decline" ? false : action === "quote" ? !canQuote(p.job as never, a) : false;
  return action !== a.recommendation;
}

export async function decide(db: Db, p: Person, s: Submission, input: { action: string; reason: string; note: string; override: string; referTo: string }) {
  const rank = deciderRank(p.job);
  need(rank >= 0, "Only an underwriter can decide.");
  need(["ready", "quoted", "declined"].includes(s.status), "This submission is not ready for a decision.");
  const action = input.action as Decision["action"];
  need(action in reasons, "Choose quote, decline or refer.");
  const owner = people.find((x) => x.id === s.data.assigneeId);
  need(!owner || rank >= deciderRank(owner.job), `This file is with ${owner?.name}. It needs a ${owner?.title.toLowerCase()} or above.`);
  const a = s.data.assessment!;
  need(action !== "quote" || canQuote(p.job as never, a), a.requiredRole ? `You cannot quote this. It needs ${a.requiredRole === "cuo" ? "the Chief Underwriting Officer" : "a senior underwriter"} or above.` : "The insured value is not agreed.");
  need(reasons[action].includes(input.reason), "Choose a reason.");
  need(input.note.trim().length >= 10, "Add a short note explaining the decision.");
  const against = goesAgainst(s, p, action);
  need(!against || input.override.trim().length >= 10, "This goes against the recommendation. Explain why.");
  let to: Person | undefined;
  if (action === "refer") {
    to = people.find((x) => x.id === input.referTo);
    need(to && deciderRank(to.job) > rank, "Choose someone with higher authority.");
  }
  const changed = s.status !== "ready";
  const decision: Decision = { action, reason: input.reason, note: input.note.trim(), override: against ? input.override.trim() : null, by: p.name, role: p.title, at: now(), referredTo: to?.name ?? null };
  s.data.decisions.push(decision);
  s.data.firstResponseAt ??= decision.at;
  if (to) s.data.assigneeId = to.id;
  s.status = action === "quote" ? "quoted" : action === "decline" ? "declined" : "ready";
  const files = await listFiles(db, s.id);
  await db.tx(async (t) => {
    await save(t, s);
    // A fixed copy of what the person saw, so audit can answer "what did we know, and why did we decide?"
    await addEvent(t, s.workspace, s.id, event(p, "decision", `${changed ? "Changed the decision: " : ""}${action === "quote" ? "Quote" : action === "decline" ? "Decline" : `Refer to ${to!.name}`}. ${input.reason}`, {
      decision,
      recommendation: a.recommendation,
      seen: {
        files: files.filter((f) => f.active).map((f) => ({ name: f.name, sha256: f.sha })),
        values: applyHuman(s.data.extraction!, s.data.human), humanChecks: s.data.human, facts: s.data.facts, assessment: a, brief: s.data.brief, briefWarnings: s.data.briefProblems,
        guide: buildGuide(s.data.guide ?? firstGuide), questions: s.data.questions, readRun: s.data.readRun, writeRun: s.data.writeRun, policyRecord: s.data.policyRecord, changes: s.data.changes,
      },
    }));
  });
}

/** Puts a new guide into use. Files still being checked are checked again; anything with an underwriter or decided keeps the guide it had. */
export async function approveGuide(db: Db, p: Person, workspace: string, settings: GuideSettings, note: string) {
  need(p.job === "cuo", "Only the Chief Underwriting Officer can approve a guide.");
  const problem = guideProblem(settings);
  need(!problem, problem ?? "");
  need(note.trim().length >= 10, "Say why the guide is changing.");
  const before = await guideInUse(db, workspace);
  const changed = (Object.keys(settingNames) as (keyof GuideSettings)[]).filter((k) => settings[k] !== before.settings[k]);
  need(changed.length, "Nothing is different from the guide in use.");
  const version = `2026.12-demo-${3 + (await approvedGuides(db, workspace)).length}`;
  const show = (k: keyof GuideSettings, v: number) => (settingNames[k].money ? usd(v) : String(v));
  await addEvent(db, workspace, null, event(p, "guide-approved", `Approved guide ${version}`, { version, settings, note: note.trim(), replaces: before.version, changes: changed.map((k) => `${settingNames[k].label}: ${show(k, before.settings[k])} to ${show(k, settings[k])}`) }));
  for (const old of (await listSubmissions(db, workspace)).filter((s) => s.status === "review")) {
    const was = old.data.assessment!;
    await reassess(db, old);
    await refreshBrief(db, old, { allowLive: false }, 0);
    await save(db, old);
    const a = old.data.assessment!;
    if (a.recommendation !== was.recommendation || a.requiredRole !== was.requiredRole || a.exceptions.length !== was.exceptions.length || a.missing.length !== was.missing.length)
      await addEvent(db, workspace, old.id, { actor: "Rules", role: "system", type: "checked", summary: `Checked again with guide ${version}: ${a.missing.length} missing, ${a.conflicts.length} conflicting, ${a.exceptions.length} guide exceptions`, detail: a });
  }
}
