// The shared version of the usage limits: every server checks and records calls in the database.
import { randomUUID } from "node:crypto";
import type { Db } from "./db.ts";
import { cooldownAfter, limitsFor, nextSlot, pacificDayStart, type Gate } from "./quota.ts";

export function databaseGate(db: Db): Gate {
  return {
    acquire: (model) =>
      db.tx(async (t) => {
        await t.query("select pg_advisory_xact_lock(hashtext($1))", [`model:${model}`]);
        const now = Date.now();
        const calls = await t.query<{ started_at: Date }>("select started_at from model_calls where model = $1 and started_at >= $2 order by started_at", [model, new Date(Math.min(pacificDayStart(now), now - 60_000))]);
        const [rest] = await t.query<{ until: Date }>("select until from model_cooldowns where model = $1", [model]);
        const blocked = nextSlot(calls.map((c) => +new Date(c.started_at)), rest ? +new Date(rest.until) : 0, limitsFor(model), now);
        if (blocked) return { ok: false, ...blocked };
        const id = randomUUID();
        await t.query("insert into model_calls (id, model, started_at) values ($1, $2, $3)", [id, model, new Date(now)]);
        return { ok: true, id };
      }),
    async report(id, model, outcome) {
      await db.query("update model_calls set ok = $2, status = $3, ms = $4 where id = $1", [id, outcome.ok, outcome.status ?? null, outcome.ms]);
      const until = outcome.ok ? 0 : cooldownAfter(outcome, Date.now());
      if (until) await db.query("insert into model_cooldowns (model, until) values ($1, $2) on conflict (model) do update set until = greatest(model_cooldowns.until, excluded.until)", [model, new Date(until)]);
    },
  };
}

export async function usageToday(db: Db, models: string[]) {
  const start = new Date(pacificDayStart(Date.now()));
  return Promise.all(models.map(async (model) => {
    const [r] = await db.query<{ n: number }>("select count(*)::int as n from model_calls where model = $1 and started_at >= $2", [model, start]);
    return { model, used: r.n, limit: limitsFor(model).perDay };
  }));
}
