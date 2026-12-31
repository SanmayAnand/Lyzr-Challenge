// One key, several models. Calls wait their turn, and a busy model hands over to the next one.
import { GoogleGenAI } from "@google/genai";
import { memoryGate, type Gate } from "./quota.ts";

export type Part = { type: "text"; text: string } | { type: "document"; data: string; mime_type: "application/pdf" } | { type: "image"; data: string; mime_type: "image/jpeg" | "image/png" };
export type ModelRequest = { model: string; system: string; input: Part[]; schema: unknown };
export type ModelClient = (request: ModelRequest) => Promise<string>;
export type ModelResult<T> = { value: T; model: string; skipped: { model: string; reason: string }[] };
export type CallOptions = { gate?: Gate; budgetMs?: number; pauseMs?: number };

/** No model can answer yet. `retryAt` says when it is worth trying again. */
export class BusyError extends Error {
  retryAt: number;
  constructor(retryAt: number, detail: string) {
    super(`No model is available: ${detail}`);
    this.retryAt = retryAt;
  }
}

const MODEL_TIMEOUT_MS = 25_000;
const MAX_ATTEMPTS = 6;

const list = (value: string | undefined, fallback: string) =>
  (value || fallback).split(",").map((m) => m.trim()).filter(Boolean);

// Flash-Lite goes first for both jobs: it passed our tests, and its daily limit is 25 times higher.
export const models = {
  read: () => list(process.env.GEMINI_READ_MODELS, "gemini-3.5-flash-lite,gemini-3.8-flash"),
  write: () => list(process.env.GEMINI_WRITE_MODELS, "gemini-3.5-flash-lite,gemini-3.8-flash"),
};

export function geminiClient(apiKey = process.env.GEMINI_API_KEY): ModelClient {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, system, input, schema }) => {
    // No SDK retries: a slow or busy model is dropped quickly so the next one can answer.
    const result = await ai.interactions.create(
      {
        model,
        system_instruction: system,
        input,
        response_format: { type: "text", mime_type: "application/json", schema },
        store: false,
      },
      { timeout: MODEL_TIMEOUT_MS, maxRetries: 0 },
    );
    if (!result.output_text) throw new Error("The model returned no text");
    return result.output_text;
  };
}

/** Quota, overload and malformed answers move on to the next model. A bad key or request does not. */
const canTryNext = (status: number | undefined) => status === undefined || status === 429 || status >= 500;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function callModels<T>(
  client: ModelClient,
  modelNames: string[],
  request: Omit<ModelRequest, "model">,
  parse: (json: unknown) => T,
  { gate = memoryGate(), budgetMs = 60_000, pauseMs = 2_000 }: CallOptions = {},
): Promise<ModelResult<T>> {
  const deadline = Date.now() + budgetMs;
  const skipped: { model: string; reason: string }[] = [];
  let attempts = 0;
  for (;;) {
    let retryAt = Infinity;
    for (const model of modelNames) {
      const slot = await gate.acquire(model);
      if (!slot.ok) {
        retryAt = Math.min(retryAt, slot.retryAt);
        if (!skipped.some((s) => s.model === model && s.reason === slot.reason)) skipped.push({ model, reason: slot.reason });
        continue;
      }
      const started = Date.now();
      try {
        const value = parse(JSON.parse(await client({ ...request, model })));
        await gate.report(slot.id, model, { ok: true, ms: Date.now() - started });
        return { value, model, skipped };
      } catch (error) {
        const status = (error as { status?: number }).status;
        const message = error instanceof Error ? error.message : String(error);
        await gate.report(slot.id, model, { ok: false, status, message, ms: Date.now() - started });
        if (!canTryNext(status)) throw error;
        skipped.push({ model, reason: message.slice(0, 200) });
        retryAt = Math.min(retryAt, Date.now() + pauseMs);
        attempts++;
      }
    }
    const wakeAt = Math.max(retryAt, Date.now() + Math.min(pauseMs, 250));
    if (attempts >= MAX_ATTEMPTS || wakeAt > deadline) throw new BusyError(Math.max(retryAt, Date.now() + 15_000), skipped.map((s) => `${s.model}: ${s.reason}`).join("; "));
    await sleep(wakeAt - Date.now());
  }
}
