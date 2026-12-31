import assert from "node:assert/strict";
import { test } from "node:test";
import { samples } from "../samples/submissions.ts";
import { readEvents } from "../lib/audit.ts";
import { getDb } from "../lib/db.ts";
import type { ModelClient } from "../lib/gemini.ts";
import { personById } from "../lib/people.ts";
import { processSubmission } from "../lib/pipeline.ts";
import type { Extraction } from "../lib/reader.ts";
import { getSubmission, listSubmissions, UserError, type Submission } from "../lib/store.ts";
import * as work from "../lib/workflow.ts";
import { readFile } from "node:fs/promises";
import { readDocument } from "../lib/documents.ts";
import { fieldChecks, performance, testFiles } from "../lib/insights.ts";
import { checkSources } from "../lib/reader.ts";
import { firstGuide } from "../lib/guide.ts";
import { guideInUse } from "../lib/guide-in-use.ts";
import { byAge, byUrgency, leftWaiting, urgency } from "../lib/priority.ts";
import { ask } from "../lib/questions.ts";
import { draftReminder, reminderDue } from "../lib/reminders.ts";

process.env.TEST_DB = "memory";
const db = await getDb();
const WS = "test";
const [maya, hannah, anita, victor, grace] = ["maya", "hannah", "anita", "victor", "grace"].map((id) => personById(id)!);
const refused = (run: Promise<unknown>, pattern: RegExp) => assert.rejects(run, (e) => e instanceof UserError && pattern.test(e.message));

/** Stands in for Gemini: finds each known value in the documents it is sent. */
function fakeReader(sampleId: string, change: (x: Extraction) => void = () => {}): ModelClient {
  return async ({ input }) => {
    const s = samples.find((x) => x.id === sampleId)!;
    const files = input.flatMap((p, i) => (p.type === "text" && p.text.startsWith("File: ") ? [{ name: p.text.slice(6), part: input[i + 1] }] : []));
    if (!files.length) throw Object.assign(new Error("off"), { status: 400 }); // The writer is off, so the template is used.
    const replied = files.some((f) => f.name === "broker-reply.txt");
    const facts = { ...s.facts, ...(replied ? s.reply!.facts : {}) };
    const app = (value: never, quote = String(value)) => ({ value, source: { file: "application.pdf", ref: "p1", quote } });
    const cell = (col: string, row: number, value: unknown, quote = String(value)) => (value === null ? null : { value, source: { file: "schedule.xlsx", ref: `Locations!${col}${row}`, quote } });
    const x = {
      businessName: app(facts.businessName as never), taxId: app(facts.taxId as never), industry: app(facts.industry as never), industryClass: facts.industry, startDate: app(facts.startDate as never),
      statedTiv: app(facts.statedTiv as never, `$${facts.statedTiv!.toLocaleString("en-US")}`), scheduleUnit: null,
      locations: facts.locations.map((l, i) => ({
        id: l.id, address: cell("B", i + 5, l.address), state: cell("C", i + 5, l.state), construction: cell("D", i + 5, l.construction), yearBuilt: cell("E", i + 5, l.yearBuilt), areaSqFt: cell("F", i + 5, l.areaSqFt),
        sprinklered: cell("G", i + 5, l.sprinklered, l.sprinklered ? "Yes" : "No"), buildingValue: cell("H", i + 5, l.buildingValue), contentsValue: cell("I", i + 5, l.contentsValue), incomeValue: cell("J", i + 5, l.incomeValue),
      })),
      claims: facts.claims && { asOf: { value: facts.claims.asOf, source: { file: "claims-history.pdf", ref: "p1", quote: facts.claims.asOf } }, losses: facts.claims.losses.map((c) => ({ date: { value: c.date, source: { file: "claims-history.pdf", ref: "p1", quote: c.date } }, amount: { value: c.amount, source: { file: "claims-history.pdf", ref: "p1", quote: `$${c.amount!.toLocaleString("en-US")}` } } })) },
      brokerComments: [],
    } as unknown as Extraction;
    change(x);
    return JSON.stringify(x);
  };
}

const get = async (ref: string) => (await getSubmission(db, WS, ref))!;
const options = (id: string, change?: (x: Extraction) => void) => ({ client: fakeReader(id, change), allowLive: true, fresh: true });
async function read(ref: string, id = ref, change?: (x: Extraction) => void): Promise<Submission> {
  await db.query("delete from model_cooldowns");
  await db.query("delete from model_calls"); // These tests are not about the limits, which quota.test.ts covers.
  assert.equal(await processSubmission(db, await get(ref), options(id, change)), "done");
  return get(ref);
}
async function load(id: string) {
  const { readdir, readFile } = await import("node:fs/promises");
  const s = samples.find((x) => x.id === id)!;
  const files = await Promise.all((await readdir(`samples/files/${id}`)).map(async (name) => ({ name, bytes: new Uint8Array(await readFile(`samples/files/${id}/${name}`)) })));
  const ref = await work.uploadSubmission(db, WS, files, s.broker);
  await db.query("update submissions set received_date = $1, data = replace(data, '\"sampleId\":null', $2) where workspace = $3 and ref = $4", [s.facts.receivedDate, `"sampleId":"${id}"`, WS, ref]);
  return ref;
}
const decision = (action: string, reason: string, more = {}) => ({ action, reason, note: "Reviewed the whole file.", override: "", referTo: "", ...more });

test("a clean submission goes from upload to a recorded quote", async () => {
  const ref = await load("TF-1001");
  await read(ref, "TF-1001");
  await refused(work.sendToUnderwriter(db, maya, await get(ref), options("TF-1001")), /insured value to confirm/);
  await refused(work.confirmTiv(db, hannah, await get(ref)), /assistant/);
  await work.confirmTiv(db, maya, await get(ref));
  await work.sendToUnderwriter(db, maya, await get(ref), options("TF-1001"));
  await refused(work.decide(db, maya, await get(ref), decision("quote", "Within the guide")), /Only an underwriter/);
  await refused(work.decide(db, grace, await get(ref), decision("quote", "Within the guide")), /Only an underwriter/);
  await refused(work.decide(db, hannah, await get(ref), decision("decline", "Other")), /goes against/);
  await work.decide(db, hannah, await get(ref), decision("quote", "Within the guide"));
  assert.equal((await get(ref)).status, "quoted");
  const s = await get(ref);
  const { events, intact } = await readEvents(db, WS, s.id);
  assert.equal(intact, true);
  const detail = events.at(-1)!.detail as { seen: { files: unknown[]; facts: { statedTiv: number } } };
  assert.equal(detail.seen.facts.statedTiv, 8_400_000);
  assert.equal(detail.seen.files.length, 4);
});

test("a conflict blocks quoting until the broker replies, then needs a senior", async () => {
  const ref = await load("TF-1004");
  const s = await read(ref, "TF-1004");
  assert.match(work.blockers(s).join(), /disagree/);
  await refused(work.confirmTiv(db, maya, s), /not agreed/);
  await refused(work.correctValue(db, maya, await get(ref), "statedTiv", "11,350,000", "", options("TF-1004")), /not in any of the documents/);
  await work.sendRequest(db, maya, await get(ref), "Insured value", "Which figure is right?");
  await work.receiveReply(db, await get(ref), null);
  const after = await read(ref, "TF-1004");
  assert.equal(after.data.assessment!.tiv, 11_350_000);
  await work.confirmTiv(db, maya, after);
  await work.sendToUnderwriter(db, maya, await get(ref), options("TF-1004"));
  assert.equal((await get(ref)).data.assigneeId, "anita");
  await refused(work.decide(db, hannah, await get(ref), decision("quote", "Within the guide")), /senior underwriter or above/);
  await work.decide(db, anita, await get(ref), decision("quote", "Within the guide"));
});

test("a referral moves up, never sideways, and a decision can be changed without losing the first", async () => {
  const ref = await load("TF-1007");
  await work.confirmTiv(db, maya, await read(ref, "TF-1007"));
  await work.sendToUnderwriter(db, maya, await get(ref), options("TF-1007"));
  await refused(work.decide(db, anita, await get(ref), decision("refer", "Guide exception", { referTo: "hannah" })), /higher authority/);
  await work.decide(db, anita, await get(ref), decision("refer", "Guide exception", { referTo: "victor" }));
  await refused(work.decide(db, anita, await get(ref), decision("quote", "Other")), /Chief Underwriting Officer/i);
  await work.decide(db, victor, await get(ref), decision("decline", "Outside the guide"));
  await work.decide(db, victor, await get(ref), decision("quote", "Exception acceptable with controls in place"));
  assert.deepEqual((await get(ref)).data.decisions.map((d) => d.action), ["refer", "decline", "quote"]);
});

test("a misread value is caught, and can only be corrected to something a document says", async () => {
  const ref = await load("TF-1005");
  const s = await read(ref, "TF-1005", (x) => (x.locations[0].yearBuilt!.value = 1912));
  assert.deepEqual(work.openChecks(s.data), ["locations.0.yearBuilt"]);
  await refused(work.correctValue(db, maya, s, "locations.0.yearBuilt", "1899", "", options("TF-1005")), /not in any/);
  await work.correctValue(db, maya, await get(ref), "locations.0.yearBuilt", "2012", "Misread", options("TF-1005"));
  const fixed = await get(ref);
  assert.equal(fixed.data.facts!.locations[0].yearBuilt, 2012);
  assert.deepEqual(work.openChecks(fixed.data), []);
});

test("the second broker's copy is flagged as a possible duplicate", async () => {
  const s = await read(await load("TF-1009"), "TF-1009");
  assert.equal(s.data.duplicates[0].why, "Same tax ID");
  assert.match(work.blockers(s).join(), /duplicate/);
});

test("a busy model leaves the submission in line instead of failing it", async () => {
  await db.query("delete from model_cooldowns");
  const ref = await load("TF-1010");
  const busy: ModelClient = async () => { throw Object.assign(new Error("Quota exceeded per day"), { status: 429 }); };
  assert.equal(await processSubmission(db, await get(ref), { client: busy, allowLive: true, fresh: true }), "waiting");
  const s = await get(ref);
  assert.equal(s.status, "queued");
  assert.ok(+s.retryAt! > Date.now());
});

test("the database refuses to change or delete audit entries", async () => {
  await assert.rejects(db.query("update events set body = '{}'"), /cannot be changed/);
  await assert.rejects(db.query("delete from events"), /cannot be changed/);
});

test("a schedule in thousands always needs a person, even when the quote matches exactly", async () => {
  const doc = await readDocument({ name: "schedule.xlsx", bytes: new Uint8Array(await readFile("samples/files/TF-1012/schedule.xlsx")) });
  const cell = (value: unknown, ref: string, quote: string) => ({ value, source: { file: "schedule.xlsx", ref, quote } });
  const found = checkSources({ scheduleUnit: cell("$000s", "SOV!A1", "$000s"), statedTiv: cell(3100, "SOV!H4", "3100") } as unknown as Extraction, [doc]);
  assert.deepEqual(found.map((x) => [x.path, x.verified]), [["scheduleUnit", false], ["statedTiv", true]]);
});

test("a broker's reply shows what changed, and points out changes nobody asked for", async () => {
  const ref = await load("TF-1003");
  const s = await read(ref, "TF-1003");
  await work.sendRequest(db, maya, s, "Building details", "Please send the missing building details.");
  await work.receiveReply(db, await get(ref), null);
  const after = await read(ref, "TF-1003", (x) => (x.locations[0].areaSqFt!.value += 1000));
  const { items, results } = after.data.changes!;
  assert.ok(items.some((x) => x.asked && x.before === "Missing"));
  assert.deepEqual(items.filter((x) => !x.asked).map((x) => x.label), ["Location 1 square feet"]);
  assert.equal(results.find((x) => x.label === "Recommendation")!.before, "Wait for the broker");
  assert.equal(after.data.beforeReply, undefined);
  assert.match((await readEvents(db, WS, after.id)).events.map((e) => e.summary).join(), /including some we did not ask about/);
});

test("a reminder needs an assistant, is recorded, and only goes to a broker we are waiting for", async () => {
  const ref = await load("TF-1002");
  const s = await read(ref, "TF-1002");
  await refused(work.sendReminder(db, maya, s, "Reminder", "Please reply"), /not waiting/);
  await work.sendRequest(db, maya, await get(ref), "Claims history", "Please send the claims history.");
  await refused(work.sendReminder(db, hannah, await get(ref), "Reminder", "Please reply"), /assistant/);
  const draft = draftReminder((await get(ref)).data);
  assert.match(draft.body, /Claims history is missing/);
  await work.sendReminder(db, maya, await get(ref), draft.subject, draft.body);
  const { events } = await readEvents(db, WS, s.id);
  assert.equal(events.at(-1)!.type, "reminder-sent");
  assert.equal((events.at(-1)!.detail as { early: boolean }).early, true);
});

test("reminders fall due after two working days, not counting weekends", () => {
  const sent = (at: string) => ({ requestSent: { by: "", at, subject: "", body: "" } });
  const friday = sent("2027-01-08T15:00:00Z");
  assert.deepEqual(reminderDue(friday, new Date("2027-01-11T15:00:00Z")), { on: "2027-01-12", due: false });
  assert.equal(reminderDue(friday, new Date("2027-01-12T15:00:00Z")).due, true);
  // 1 am in London is still the evening before in New York.
  assert.equal(reminderDue(sent("2027-01-06T01:00:00Z"), new Date("2027-01-07T15:00:00Z")).due, true);
});

test("performance counts and corrections come from the visitor's own records", async () => {
  const p = performance(await listSubmissions(db, WS));
  assert.equal(p.held.reduce((n, h) => n + h.refs.length, 0) + (await listSubmissions(db, WS)).filter((s) => ["quoted", "declined"].includes(s.status)).length, p.total);
  assert.ok(p.answered > 0 && p.medianMs !== null && p.sameDay <= p.answered);
  const year = (await fieldChecks(db, WS)).find((f) => f.field === "Year built")!;
  assert.equal(year.corrected, 1);
  assert.equal(year.latest.text, "1912 changed to 2012");
  assert.deepEqual(await fieldChecks(db, "someone-else"), []);
});

/** Loads a sample and uses its saved reading, so no AI is involved. */
async function loadSaved(id: string) {
  const ref = await load(id);
  assert.equal(await processSubmission(db, await get(ref), { allowLive: false }), "done");
  return ref;
}

test("a missing page is noticed from the page numbers, and the broker is asked for it", async () => {
  const s = await get(await loadSaved("TF-1019"));
  assert.ok(s.data.assessment!.missing.some((m) => m.message === "Page 2 of 3 of schedule.pdf is missing"));
  await work.sendRequest(db, maya, s, "Missing page", "Please send page 2.");
  await work.receiveReply(db, await get(s.ref), null);
  assert.equal(await processSubmission(db, await get(s.ref), { allowLive: false }), "done");
  assert.equal((await get(s.ref)).data.assessment!.recommendation, "quote");
});

test("a test file records whether the planted mistake was caught, and never goes further", async () => {
  const missed = await loadSaved("TF-1021");
  let s = await get(missed);
  assert.equal(s.data.facts!.locations[1].yearBuilt, 1996);
  assert.deepEqual(work.openChecks(s.data), [], "nothing on screen gives the test away");
  await work.confirmTiv(db, maya, s);
  await work.sendToUnderwriter(db, maya, await get(missed), { allowLive: false });
  s = await get(missed);
  assert.deepEqual([s.status, s.data.testResult!.caught, s.data.policyRecord, s.data.assigneeId], ["tested", false, undefined, undefined]);

  const caught = await loadSaved("TF-1021");
  await work.correctValue(db, maya, await get(caught), "locations.1.yearBuilt", "1961", "That was the roof", { allowLive: false });
  s = await get(caught);
  assert.deepEqual([s.status, s.data.testResult!.caught], ["tested", true]);
  await refused(work.decide(db, anita, s, decision("quote", "Within the guide")), /not ready/);

  const all = await listSubmissions(db, WS);
  assert.equal(testFiles(all).done.length, 2);
  assert.equal(performance(all).total, all.length - 2);
  assert.ok(!(await fieldChecks(db, WS)).some((f) => f.latest.ref === caught), "a planted mistake is not counted against the agent");
});

test("a new guide needs the Chief Underwriting Officer, changes open files and leaves decided ones alone", async () => {
  const ws = "guide";
  const { seedWorkspace } = work;
  await seedWorkspace(db, ws);
  const at = async (ref: string) => (await getSubmission(db, ws, ref))!;
  await work.confirmTiv(db, maya, await at("TF-1001"));
  await work.sendToUnderwriter(db, maya, await at("TF-1001"), { allowLive: false });
  await work.decide(db, hannah, await at("TF-1001"), decision("quote", "Within the guide"));
  const settings = { ...firstGuide.settings, underwriterMax: 7_000_000 };
  await refused(work.approveGuide(db, anita, ws, settings, "Too much with one person"), /Chief Underwriting Officer/);
  await refused(work.approveGuide(db, victor, ws, firstGuide.settings, "Too much with one person"), /Nothing is different/);
  await refused(work.approveGuide(db, victor, ws, { ...settings, seniorMax: 5_000_000 }, "Too much with one person"), /higher/);
  assert.equal((await at("TF-1007")).data.assessment!.requiredRole, "senior");
  const before = (await at("TF-1013")).data.assessment!;
  await work.approveGuide(db, victor, ws, settings, "Too much with one person");
  const [open, decided] = [await at("TF-1013"), await at("TF-1001")];
  assert.deepEqual([before.requiredRole, open.data.assessment!.requiredRole, open.data.assessment!.guideVersion], ["underwriter", "senior", "2026.12-demo-3"]);
  assert.deepEqual([decided.data.assessment!.requiredRole, decided.data.assessment!.guideVersion], ["underwriter", firstGuide.version]);
  assert.equal((await readEvents(db, ws, null)).intact, true);
  assert.equal((await at("TF-1004")).data.assessment!.guideVersion, "2026.12-demo-3");
  assert.deepEqual(await guideInUse(db, "someone-else"), firstGuide);
});

test("the queue puts the nearest start date and the longest wait first, and ignores the broker", async () => {
  const s = await get(await loadSaved("TF-1005"));
  const now = new Date("2026-12-31T15:00:00Z");
  const make = (startDate: string, receivedDate: string, firm = "A") => ({ ...s, receivedDate, data: { ...s.data, broker: { ...s.data.broker, firm }, facts: { ...s.data.facts!, startDate } } });
  assert.equal(urgency(make("2027-01-10", "2026-12-31"), now).starts, "Starts in 10 days");
  assert.equal(urgency(make("2027-06-01", "2026-12-24"), now).waited, 5);
  assert.equal(urgency(make("2026-12-30", "2026-12-31"), now).starts, "Start date has passed");
  assert.deepEqual(urgency(make("2027-01-10", "2026-12-31", "A"), now), urgency(make("2027-01-10", "2026-12-31", "Zed"), now));
  const order = byUrgency([make("2027-06-01", "2026-12-31"), make("2027-01-10", "2026-12-31"), make("2027-06-01", "2026-12-24")], now).map((x) => `${x.s.data.facts!.startDate} ${x.u.waited}`);
  assert.deepEqual(order, ["2027-01-10 0", "2027-06-01 5", "2027-06-01 0"]);
});

test("questions are few, need a source, and are given back when the AI is busy", async () => {
  const ref = await loadSaved("TF-1001");
  const reply = (a: object): ModelClient => async () => JSON.stringify(a);
  const put = async (who: typeof maya, q: string, client: ModelClient, allowLive = true) => {
    await db.query("delete from model_cooldowns");
    await db.query("delete from model_calls");
    return ask(db, who, await get(ref), q, { client, allowLive });
  };
  const good = { found: true, answer: "One claim of $18,500, and one of $999,999.", sources: [{ file: "claims-history.pdf", ref: "p1", quote: "$18,500" }, { file: "claims-history.pdf", ref: "p1", quote: "$999,999" }] };
  await refused(put(grace, "Any claims?", reply(good)), /Only assistants and underwriters/);
  await refused(put(hannah, "Any claims?", reply(good), false), /not available where you are/);
  const busy: ModelClient = async () => { throw Object.assign(new Error("Quota exceeded per day"), { status: 429 }); };
  await refused(put(hannah, "Any claims?", busy), /did not use up a question/);
  assert.equal((await db.query("select 1 from questions")).length, 0);

  await put(hannah, "Any claims?", reply(good));
  await put(hannah, "Who owns the building?", reply({ found: true, answer: "Bob owns it.", sources: [{ file: "email.txt", ref: "body", quote: "owned by Bob" }] }));
  const [first, second] = (await get(ref)).data.questions!;
  assert.deepEqual([first.sources.length, first.warnings], [1, ["999,999 is not written in the files."]]);
  assert.match(second.answer, /could not show where/);
  await refused(put(hannah, "One more thing?", reply(good)), /had its 2 questions/);

  await db.query("insert into questions (id, workspace) select 'x' || n, $1 from generate_series(1, 5) n", [WS]);
  const other = await loadSaved("TF-1005");
  await refused(ask(db, hannah, await get(other), "Any claims here?", { client: reply(good), allowLive: true }), /today's 5 questions/);
});

test("older incomplete files are pointed out until the broker is asked", async () => {
  const ref = await loadSaved("TF-1002"); // Received December 28.
  const late = async (day: string) => leftWaiting(await listSubmissions(db, WS), new Date(`${day}T15:00:00Z`)).some((s) => s.ref === ref);
  assert.deepEqual([await late("2026-12-29"), await late("2026-12-30")], [false, true]);
  const newer = await get(await loadSaved("TF-1019"));
  const soon = { ...newer, data: { ...newer.data, facts: { ...newer.data.facts!, startDate: "2027-01-02" } } };
  assert.equal(byAge([soon, await get(ref)], new Date("2026-12-31T15:00:00Z"))[0].s.ref, ref, "age comes before a near start date");
  await work.sendRequest(db, maya, await get(ref), "Claims history", "Please send the claims history.");
  assert.equal(await late("2026-12-30"), false);
});
