import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readDocument } from "../lib/documents.ts";
import { callModels, type ModelClient } from "../lib/gemini.ts";
import type { Gate } from "../lib/quota.ts";
import { isVerified } from "../lib/reader.ts";

const load = async (id: string, name: string) => readDocument({ name, bytes: new Uint8Array(await readFile(`samples/files/${id}/${name}`)) });
const docs = [await load("TF-1001", "application.pdf"), await load("TF-1001", "schedule.xlsx"), await load("TF-1001", "email.txt")];
const cite = (value: string | number | boolean, file: string, ref: string, quote: string) => isVerified({ value, source: { file, ref, quote } }, docs);

test("accepts values that are where the agent says they are", () => {
  assert.equal(cite(8_400_000, "application.pdf", "p1", "$8,400,000"), true);
  assert.equal(cite(3_900_000, "schedule.xlsx", "Locations!H5", "3,900,000"), true);
  assert.equal(cite(true, "schedule.xlsx", "Locations!G5", "Yes"), true);
  assert.equal(cite("2027-02-01", "application.pdf", "p1", "2027-02-01"), true);
});

test("rejects a wrong value, place or quote", () => {
  assert.equal(cite(9_400_000, "application.pdf", "p1", "$8,400,000"), false);
  assert.equal(cite(400_000, "application.pdf", "p1", "400,000"), false);
  assert.equal(cite(3_900_000, "schedule.xlsx", "Locations!H6", "3,900,000"), false);
  assert.equal(cite(8_400_000, "application.pdf", "p2", "$8,400,000"), false);
  assert.equal(cite(false, "schedule.xlsx", "Locations!G5", "Yes"), false);
  assert.equal(cite("", "application.pdf", "p1", ""), false);
});

const request = { system: "", input: [], schema: {} };
// Never blocks, so these tests cover only the hand-over between models.
const openGate: Gate = { acquire: async () => ({ ok: true, id: "" }), report: async () => {} };
const failing = (status: number) => Object.assign(new Error(`status ${status}`), { status });

test("falls back to the next model when one is out of quota", async () => {
  const client: ModelClient = async ({ model }) => {
    if (model === "first") throw failing(429);
    return '{"ok":true}';
  };
  const result = await callModels(client, ["first", "second"], request, (x) => x);
  assert.equal(result.model, "second");
  assert.equal(result.skipped[0].model, "first");
});

test("falls back when an answer is not valid JSON", async () => {
  const client: ModelClient = async ({ model }) => (model === "first" ? "not json" : "{}");
  assert.equal((await callModels(client, ["first", "second"], request, (x) => x)).model, "second");
});

test("does not retry a rejected key", async () => {
  let calls = 0;
  const client: ModelClient = async () => {
    calls++;
    throw failing(401);
  };
  await assert.rejects(callModels(client, ["first", "second"], request, (x) => x));
  assert.equal(calls, 1);
});

test("tries the list again after a pause when every model is busy", async () => {
  let calls = 0;
  const client: ModelClient = async () => {
    if (++calls <= 2) throw failing(503);
    return "{}";
  };
  const result = await callModels(client, ["first", "second"], request, (x) => x, { gate: openGate, pauseMs: 0 });
  assert.equal(result.model, "first");
  assert.equal(result.skipped.length, 2);
});
