import assert from "node:assert/strict";
import { test } from "node:test";
import { assess, canQuote, requiredRole, type Facts } from "../lib/rules.ts";
import { samples } from "../samples/submissions.ts";

for (const s of samples) {
  test(`${s.id}: ${s.title}`, () => {
    const a = assess(s.facts);
    assert.equal(a.recommendation, s.expected.recommendation);
    assert.equal(a.requiredRole, s.expected.requiredRole);
    const rules = [...a.missing, ...a.conflicts, ...a.exceptions].map((x) => x.rule);
    assert.deepEqual(rules.sort(), [...s.expected.rules].sort());
  });
}

test("authority limits include the stated amount", () => {
  assert.equal(requiredRole(10_000_000), "underwriter");
  assert.equal(requiredRole(10_000_001), "senior");
  assert.equal(requiredRole(50_000_000), "senior");
  assert.equal(requiredRole(50_000_001), "cuo");
});

test("nobody can quote above their authority or without an agreed value", () => {
  assert.equal(canQuote("underwriter", { requiredRole: "senior" }), false);
  assert.equal(canQuote("senior", { requiredRole: "senior" }), true);
  assert.equal(canQuote("senior", { requiredRole: "cuo" }), false);
  assert.equal(canQuote("cuo", { requiredRole: "cuo" }), true);
  assert.equal(canQuote("cuo", { requiredRole: null }), false);
});

const base = samples[0].facts;
const rulesFor = (f: Facts) => {
  const a = assess(f);
  return [...a.missing, ...a.conflicts, ...a.exceptions].map((x) => x.rule);
};

test("claims history may be 90 days old but not 91", () => {
  assert.deepEqual(rulesFor({ ...base, claims: { asOf: "2026-09-29", losses: [] } }), []);
  assert.deepEqual(rulesFor({ ...base, claims: { asOf: "2026-09-28", losses: [] } }), ["M-CLAIMS-OLD"]);
});

test("claims thresholds apply only above the limit", () => {
  const losses = (...amounts: number[]) => ({ ...base, claims: { asOf: "2026-12-01", losses: amounts.map((amount) => ({ date: "2025-01-01", amount })) } });
  assert.deepEqual(rulesFor(losses(100_000, 100_000)), []);
  assert.deepEqual(rulesFor(losses(100_001)), ["G-CLAIMS-SINGLE"]);
  assert.deepEqual(rulesFor(losses(1, 1, 1)), ["G-CLAIMS-COUNT"]);
});

test("a one dollar difference in insured value blocks quoting", () => {
  const a = assess({ ...base, statedTiv: base.statedTiv! + 1 });
  assert.equal(a.tiv, null);
  assert.equal(a.recommendation, "hold");
});
