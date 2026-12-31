import assert from "node:assert/strict";
import { test } from "node:test";
import { assess } from "../lib/rules.ts";
import { buildEvidence, checkBrief, type Brief } from "../lib/writer.ts";
import { samples } from "../samples/submissions.ts";

const conflict = samples.find((s) => s.id === "TF-1004")!;
const a = assess(conflict.facts);
const evidence = buildEvidence(conflict.facts, a, []);
const good: Brief = {
  summary: "Cedar Hollow runs three stores.",
  points: [{ text: "The application says $9.6 million but the schedule says $11,350,000.", evidence: ["C1"] }],
  brokerEmail: { subject: "Insured value", body: "Which is right, $9,600,000 or $11,350,000?" },
};

test("accepts a brief that matches the evidence", () => assert.deepEqual(checkBrief(good, evidence, a), []));

test("flags invented numbers, unknown evidence and a missing broker request", () => {
  assert.match(checkBrief({ ...good, summary: "Sales are $42 million." }, evidence, a)[0], /42,000,000/);
  const uncited = checkBrief({ ...good, points: [{ text: "Fine.", evidence: ["Z9"] }] }, evidence, a);
  assert.match(uncited[0], /Unknown evidence/);
  assert.match(uncited[1], /Finding left out/);
  assert.match(checkBrief({ ...good, brokerEmail: null }, evidence, a)[0], /not drafted/);
});

test("the writer never sees who the broker is", () => {
  for (const s of samples) {
    const text = JSON.stringify(buildEvidence(s.facts, assess(s.facts), []));
    assert.ok(!text.includes(s.broker.firm) && !text.includes(s.broker.contact));
  }
});
