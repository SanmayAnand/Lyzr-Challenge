// Test files for our own staff. A made-up submission gets one wrong value that no code can catch, because the value
// really is in the file, just in the wrong column. It shows whether people check, or only click.
import { samples } from "../samples/submissions.ts";
import type { Cited, Extraction } from "./reader.ts";

export function plant(sampleId: string | null, x: Extraction) {
  const p = samples.find((s) => s.id === sampleId)?.planted;
  if (!p) return null;
  const extraction = structuredClone(x);
  const keys = p.path.split(".");
  const last = keys.pop()!;
  const parent = keys.reduce<unknown>((node, k) => (node as Record<string, unknown> | undefined)?.[k], extraction) as Record<string, Cited> | undefined;
  if (!parent?.[last]) return null;
  const truth = parent[last];
  const shown: Cited = { value: p.value, source: { ...truth.source, quote: p.quote } };
  parent[last] = shown;
  return { extraction, planted: { path: p.path, truth, shown } };
}
