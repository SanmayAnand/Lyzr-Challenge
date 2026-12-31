// Results made in advance for the sample files, so they never use the daily limit.
import { existsSync, readFileSync } from "node:fs";

export type Saved<T> = { value: T; model: string; at: string };
let all: Record<string, Saved<unknown>> | undefined;
export const prepared = <T>(key: string) =>
  (all ??= existsSync("samples/prepared.json") ? (JSON.parse(readFileSync("samples/prepared.json", "utf8")) as Record<string, Saved<unknown>>) : {})[key] as Saved<T> | undefined;
