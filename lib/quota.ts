// Keeps us inside Gemini's free limits. The app counts its own calls and waits its turn instead of being refused.
export type Limits = { perMinute: number; perDay: number };
export type Slot = { ok: true; id: string } | { ok: false; retryAt: number; reason: string };
export type Outcome = { ok: boolean; status?: number; message?: string; ms: number };
export type Gate = {
  acquire(model: string): Promise<Slot>;
  report(id: string, model: string, outcome: Outcome): Promise<void>;
};

// One below Google's limits per minute, and a little below per day, to leave room for clock differences.
const known: Record<string, Limits> = {
  "gemini-3.5-flash-lite": { perMinute: 14, perDay: 480 },
  "gemini-3.8-flash": { perMinute: 4, perDay: 18 },
};
export const limitsFor = (model: string): Limits => known[model] ?? { perMinute: 4, perDay: 18 };

const DAY = 86_400_000;
/** Google resets daily limits at midnight Pacific time. */
export function pacificDayStart(now: number): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return now - (now % 1000) - (get("hour") * 3600 + get("minute") * 60 + get("second")) * 1000;
}

/** When the next call may start, or null for now. `calls` are today's start times, oldest first. */
export function nextSlot(calls: number[], cooldownUntil: number, limits: Limits, now: number): { retryAt: number; reason: string } | null {
  if (cooldownUntil > now) return { retryAt: cooldownUntil, reason: "resting after an error" };
  const dayStart = pacificDayStart(now);
  if (calls.filter((t) => t >= dayStart).length >= limits.perDay) return { retryAt: dayStart + DAY, reason: "daily limit reached" };
  const lastMinute = calls.filter((t) => t > now - 60_000);
  if (lastMinute.length >= limits.perMinute) return { retryAt: lastMinute[lastMinute.length - limits.perMinute] + 60_000, reason: "waiting for the per-minute limit" };
  return null;
}

/** How long to leave a model alone after a failure. */
export function cooldownAfter({ status, message = "" }: Outcome, now: number): number {
  if (status === 429) {
    if (/per ?day|daily/i.test(message)) return pacificDayStart(now) + DAY;
    const seconds = Number(message.match(/retry(?:Delay)?\D{0,12}(\d+(?:\.\d+)?)s/i)?.[1] ?? 30);
    return now + (seconds + 1) * 1000;
  }
  if (status !== undefined && status >= 500) return now + 20_000;
  if (/tim(ed? ?out)|abort/i.test(message)) return now + 60_000;
  return 0;
}

/** For scripts and tests. The app uses the database version, which is shared by all its servers. */
export function memoryGate(): Gate {
  const calls = new Map<string, number[]>();
  const cooldowns = new Map<string, number>();
  return {
    async acquire(model) {
      const now = Date.now();
      const list = calls.get(model) ?? [];
      const blocked = nextSlot(list, cooldowns.get(model) ?? 0, limitsFor(model), now);
      if (blocked) return { ok: false, ...blocked };
      calls.set(model, [...list, now]);
      return { ok: true, id: "" };
    },
    async report(_id, model, outcome) {
      if (!outcome.ok) cooldowns.set(model, cooldownAfter(outcome, Date.now()));
    },
  };
}
