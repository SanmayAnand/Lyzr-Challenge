"use server";
import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import type { InputFile } from "./documents";
import { addEvent } from "./audit";
import { personById } from "./people";
import { getSession, liveAllowed } from "./session";
import { getSubmission, UserError, type Submission } from "./store";
import * as work from "./workflow";
import { changes } from "./changes";
import { settingNames, type GuideSettings } from "./guide";
import { ask as askQuestion } from "./questions";

export type Result = { error?: string; done?: string };
type Session = Awaited<ReturnType<typeof getSession>>;

const text = (form: FormData, name: string) => String(form.get(name) ?? "");

/** Loads the submission, runs the action, and turns expected problems into a message on screen. */
async function act(form: FormData, run: (x: Session & { s: Submission }) => Promise<unknown>, done: string): Promise<Result> {
  try {
    const session = await getSession();
    const s = await getSubmission(session.db, session.workspace, text(form, "ref"));
    if (!s) return { error: "This submission no longer exists." };
    await run({ ...session, s });
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    console.error(error);
    return { error: "Something went wrong and nothing was saved. Try again." };
  }
  refresh();
  return { done };
}

async function files(form: FormData): Promise<InputFile[]> {
  const list = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  return Promise.all(list.map(async (f) => ({ name: f.name.replace(/[\\/]/g, "_").slice(-120), bytes: new Uint8Array(await f.arrayBuffer()) })));
}

export async function switchPerson(id: string) {
  if (personById(id)) (await cookies()).set("person", id, { httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 60 });
  refresh();
}
export async function startOver() {
  (await cookies()).delete("workspace");
  redirect("/");
}

export const correct = async (_: Result, f: FormData) =>
  act(f, async ({ db, person, s }) => work.correctValue(db, person, s, text(f, "path"), text(f, "value"), text(f, "note"), { allowLive: false }), "Corrected");
export const confirm = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.confirmValue(db, person, s, text(f, "path"), text(f, "note")), "Confirmed");
export const confirmTiv = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.confirmTiv(db, person, s), "Confirmed");
export const duplicateChecked = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.checkDuplicates(db, person, s, text(f, "note")), "Saved");
export const sendRequest = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.sendRequest(db, person, s, text(f, "subject"), text(f, "body")), "Sent");
export const sendReminder = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.sendReminder(db, person, s, text(f, "subject"), text(f, "body")), "Reminder sent");
export const sampleReply = async (_: Result, f: FormData) => act(f, ({ db, s }) => work.receiveReply(db, s, null), "Reply received");
export const uploadReply = async (_: Result, f: FormData) => act(f, async ({ db, s }) => work.receiveReply(db, s, await files(f), text(f, "replaces")), "Reply received");
export const readAgain = async (_: Result, f: FormData) => act(f, ({ db, person, s }) => work.readAgain(db, person, s), "In line to be read");
export const sendToUnderwriter = async (_: Result, f: FormData) =>
  act(f, async ({ db, person, s }) => work.sendToUnderwriter(db, person, s, { allowLive: await liveAllowed() }), "Sent to the underwriter");
export const decide = async (_: Result, f: FormData) =>
  act(f, ({ db, person, s }) => work.decide(db, person, s, { action: text(f, "action"), reason: text(f, "reason"), note: text(f, "note"), override: text(f, "override"), referTo: text(f, "referTo") }), "Decision recorded");

export const ask = async (_: Result, f: FormData) => act(f, async ({ db, person, s }) => askQuestion(db, person, s, text(f, "question"), { allowLive: await liveAllowed() }), "Answered");

export async function approveGuide(_: Result, f: FormData): Promise<Result> {
  const { db, workspace, person } = await getSession();
  const settings = Object.fromEntries(Object.keys(settingNames).map((k) => [k, Number(text(f, k) || NaN)])) as GuideSettings;
  try {
    await work.approveGuide(db, person, workspace, settings, text(f, "note"));
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    console.error(error);
    return { error: "Something went wrong. Reload the page to see which guide is in use." };
  }
  refresh();
  return { done: "Approved. Files still being checked now use this guide." };
}

async function create(run: (x: Session) => Promise<string>): Promise<Result> {
  let ref: string;
  try {
    ref = await run(await getSession());
  } catch (error) {
    if (error instanceof UserError) return { error: error.message };
    console.error(error);
    return { error: "The submission could not be created. Try again." };
  }
  redirect(`/s/${ref}`);
}
export const upload = async (_: Result, f: FormData) =>
  create(async ({ db, workspace }) => work.uploadSubmission(db, workspace, await files(f), { firm: text(f, "firm").slice(0, 100), contact: text(f, "contact").slice(0, 100), email: "" }));
export const addExtra = async (_: Result, f: FormData) => create(({ db, workspace }) => work.addExtraSample(db, workspace, text(f, "sample")));

export async function approveChange(_: Result, f: FormData): Promise<Result> {
  const { db, workspace, person } = await getSession();
  const change = changes.find((c) => c.version === text(f, "version"));
  if (person.job !== "cuo") return { error: "Only the Chief Underwriting Officer can approve a change." };
  if (!change) return { error: "That version does not exist." };
  await addEvent(db, workspace, null, { actor: person.name, role: person.title, type: "approved", summary: `Approved ${change.version}`, detail: change });
  refresh();
  return { done: "Approved" };
}
