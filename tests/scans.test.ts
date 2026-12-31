import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { isScanned, readDocument } from "../lib/documents.ts";
import { checkSources, readSubmission } from "../lib/reader.ts";

const load = async (id: string, name: string) => readDocument({ name, bytes: new Uint8Array(await readFile(`samples/files/${id}/${name}`)) });

test("a scan is read by our own text recognition, with the place of each word", async () => {
  const d = await load("TF-1013", "application-scan.pdf");
  assert.equal(isScanned(d), true);
  assert.match(d.passages[0].text, /\$9,350,000/);
  const word = d.passages[0].words!.find((w) => w.text === "$9,350,000")!;
  assert.ok(word.x > 0.3 && word.x < 0.5 && word.y > 0.2 && word.y < 0.4);
});

test("a sideways page is turned before reading, and marks still land on the page as it was sent", async () => {
  const d = await load("TF-1018", "application-scan.pdf");
  const word = d.passages[0].words!.find((w) => w.text === "$7,265,000")!;
  assert.ok(word.h > word.w && word.x > 0.66 && word.x < 0.72);
});

test("a PDF with its own text is not treated as a scan", async () => assert.equal(isScanned(await load("TF-1001", "application.pdf")), false));

test("on a photo, a value the second reading disagrees with goes to a person", async () => {
  const d = await load("TF-1013", "claims-photo.jpg");
  const amount = (value: number, quote: string) => ({ date: { value: "2023-11-27", source: { file: d.name, ref: "body", quote: "2023-11-27" } }, amount: { value, source: { file: d.name, ref: "body", quote } } });
  const reply = { businessName: null, taxId: null, industry: null, industryClass: "other", startDate: null, statedTiv: null, scheduleUnit: null, locations: [], brokerComments: [], claims: { asOf: null, losses: [amount(36_750, "$36,750"), amount(86_750, "$86,750")] } };
  const { value } = await readSubmission(async ({ input }) => {
    assert.ok(input.some((p) => p.type === "image" && p.mime_type === "image/jpeg"));
    return JSON.stringify(reply);
  }, [d]);
  const amounts = checkSources(value, [d]).filter((c) => c.path.endsWith("amount"));
  assert.deepEqual(amounts.map((c) => c.verified), [true, false]);
});
