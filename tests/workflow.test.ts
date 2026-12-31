import assert from "node:assert/strict";
import { test } from "node:test";
import { samples } from "../samples/submissions.ts";
import { readEvents } from "../lib/audit.ts";
import { getDb } from "../lib/db.ts";
import type { ModelClient } from "../lib/gemini.ts";
import { personById } from "../lib/people.ts";
import { processSubmission } from "../lib/pipeline.ts";
import type { Extraction } from "../lib/reader.ts";
import { getSubmission, UserError, type Submission } from "../lib/store.ts";
import * as work from "../lib/workflow.ts";
import { readDocument } from "../lib/documents.ts";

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

test("reads a value in thousands only with a person's confirmation", async () => {
  const doc = await readDocument({ name: "schedule.xlsx", bytes: new Uint8Array(await (await import("node:fs/promises")).readFile("samples/files/TF-1012/schedule.xlsx")) });
  const { isVerified } = await import("../lib/reader.ts");
  assert.equal(isVerified({ value: "thousands", source: { file: "schedule.xlsx", ref: "SOV!A1", quote: "all dollar amounts in $000s" } }, [doc]), false);
  assert.equal(isVerified({ value: 3100, source: { file: "schedule.xlsx", ref: "SOV!H4", quote: "3100" } }, [doc]), true);
});
