// One key, several models. If a model is busy or out of quota, the next one in the list is tried.
import { GoogleGenAI } from "@google/genai";

export type Part = { type: "text"; text: string } | { type: "document"; data: string; mime_type: "application/pdf" };
export type ModelRequest = { model: string; system: string; input: Part[]; schema: unknown };
export type ModelClient = (request: ModelRequest) => Promise<string>;
export type ModelResult<T> = { value: T; model: string; skipped: { model: string; reason: string }[] };

const MODEL_TIMEOUT_MS = 25_000;

const list = (value: string | undefined, fallback: string) =>
  (value ?? fallback).split(",").map((m) => m.trim()).filter(Boolean);

export const models = {
  read: () => list(process.env.GEMINI_READ_MODELS, "gemini-3.5-flash-lite,gemini-3.8-flash"),
  write: () => list(process.env.GEMINI_WRITE_MODELS, "gemini-3.8-flash,gemini-3.5-flash-lite"),
};

export function geminiClient(apiKey = process.env.GEMINI_API_KEY): ModelClient {
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set. Add it to .env.local.");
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
function canTryNext(error: unknown): boolean {
  const status = (error as { status?: number }).status;
  return status === undefined || status === 429 || status >= 500;
}

export async function callModels<T>(
  client: ModelClient,
  modelNames: string[],
  request: Omit<ModelRequest, "model">,
  parse: (json: unknown) => T,
  pauseMs = 5_000,
): Promise<ModelResult<T>> {
  const skipped: { model: string; reason: string }[] = [];
  // Go through the list twice, because free models are often busy only for a moment.
  for (const [i, model] of [...modelNames, ...modelNames].entries()) {
    if (i === modelNames.length) await new Promise((resolve) => setTimeout(resolve, pauseMs));
    try {
      return { value: parse(JSON.parse(await client({ ...request, model }))), model, skipped };
    } catch (error) {
      if (!canTryNext(error)) throw error;
      skipped.push({ model, reason: error instanceof Error ? error.message : String(error) });
    }
  }
  throw new Error(`Every model failed: ${skipped.map((s) => `${s.model} (${s.reason})`).join("; ")}`);
}
