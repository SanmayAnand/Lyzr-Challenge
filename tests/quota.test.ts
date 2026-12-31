import assert from "node:assert/strict";
import { test } from "node:test";
import { BusyError, callModels } from "../lib/gemini.ts";
import { cooldownAfter, nextSlot, pacificDayStart, type Gate } from "../lib/quota.ts";

const now = Date.parse("2026-12-31T20:00:00Z"); // Noon in California
const limits = { perMinute: 2, perDay: 4 };

test("the day starts at midnight Pacific time", () => {
  assert.equal(new Date(pacificDayStart(now)).toISOString(), "2026-12-31T08:00:00.000Z");
});

test("waits for the per-minute limit, then lets the call through", () => {
  const calls = [now - 50_000, now - 10_000];
  assert.equal(nextSlot(calls, 0, limits, now)?.retryAt, now + 10_000);
  assert.equal(nextSlot(calls, 0, limits, now + 10_001), null);
});

test("stops at the daily limit until midnight, ignoring yesterday's calls", () => {
  const today = [1, 2, 3, 4].map((h) => now - h * 3_600_000).reverse();
  assert.equal(nextSlot(today, 0, limits, now)?.retryAt, Date.parse("2027-01-01T08:00:00Z"));
  assert.equal(nextSlot(today.map((t) => t - 86_400_000), 0, limits, now), null);
});

test("follows Google's wait time after too many requests", () => {
  assert.equal(cooldownAfter({ ok: false, status: 429, message: "Please retry in 12.5s.", ms: 1 }, now), now + 13_500);
  assert.equal(cooldownAfter({ ok: false, status: 429, message: "Quota exceeded: GenerateRequestsPerDay", ms: 1 }, now), Date.parse("2027-01-01T08:00:00Z"));
  assert.ok(cooldownAfter({ ok: false, status: 503, message: "busy", ms: 1 }, now) > now);
});

const request = { system: "", input: [], schema: {} };

test("waits its turn instead of failing", async () => {
  let asked = 0;
  const gate: Gate = {
    acquire: async () => (++asked === 1 ? { ok: false, retryAt: Date.now() + 30, reason: "waiting" } : { ok: true, id: "" }),
    report: async () => {},
  };
  const result = await callModels(async () => "{}", ["only"], request, (x) => x, { gate, pauseMs: 0 });
  assert.equal(result.model, "only");
});

test("says when to come back if no model is free in time", async () => {
  const retryAt = Date.now() + 3_600_000;
  const gate: Gate = { acquire: async () => ({ ok: false, retryAt, reason: "daily limit reached" }), report: async () => {} };
  let called = false;
  const run = callModels(async () => ((called = true), "{}"), ["only"], request, (x) => x, { gate });
  await assert.rejects(run, (e) => e instanceof BusyError && e.retryAt === retryAt);
  assert.equal(called, false);
});
