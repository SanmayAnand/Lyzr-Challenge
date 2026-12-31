// Writes each sample submission as the files a broker would send.
import { createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { finished } from "node:stream/promises";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { samples, type Sample } from "../samples/submissions.ts";

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;
const FOOTER = "Fictional sample document created for a demonstration.";

async function pdf(path: string, title: string, draw: (d: PDFKit.PDFDocument) => void) {
  const d = new PDFDocument({ size: "LETTER", margin: 54, info: { Title: title, CreationDate: new Date("2026-12-31T00:00:00Z") } });
  const out = createWriteStream(path);
  d.pipe(out);
  d.font("Helvetica-Bold").fontSize(17).text(title).moveDown(0.8);
  draw(d);
  d.font("Helvetica").fontSize(8).fillColor("#666").text(FOOTER, 54, 720, { lineBreak: false });
  d.end();
  await finished(out);
}

function field(d: PDFKit.PDFDocument, label: string, value: string) {
  const y = d.y;
  d.font("Helvetica").fontSize(9).fillColor("#555").text(label, 54, y, { width: 170 });
  const labelEnd = d.y;
  d.fontSize(10.5).fillColor("#000").text(value, 230, y, { width: 328 });
  d.y = Math.max(d.y, labelEnd) + 9;
  d.moveTo(54, d.y - 5).lineTo(558, d.y - 5).lineWidth(0.4).strokeColor("#ccc").stroke();
}

async function application(dir: string, s: Sample) {
  await pdf(`${dir}/application.pdf`, "Commercial Property and General Liability Application", (d) => {
    const f = s.facts;
    field(d, "Applicant", f.businessName!);
    field(d, "Mailing address", s.address);
    field(d, "Federal tax ID", f.taxId!);
    field(d, "Industry", f.industry!);
    field(d, "Description of operations", s.operations);
    field(d, "Proposed start date", f.startDate!);
    field(d, "Number of locations", String(f.locations.length));
    field(d, "Total insured value, all locations", usd(f.statedTiv!));
    field(d, "Coverage requested", "Property (building, contents, business income) and general liability");
    field(d, "Broker", `${s.broker.firm}, ${s.broker.contact}`);
  });
}

async function claims(dir: string, s: Sample) {
  const c = s.facts.claims;
  if (!c) return;
  await pdf(`${dir}/claims-history.pdf`, "Claims History", (d) => {
    field(d, "Insured", s.facts.businessName!);
    field(d, "Information as of", c.asOf!);
    d.moveDown(1);
    const row = (a: string, b: string, bold = false) => {
      const y = d.y;
      d.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10).fillColor("#000");
      d.text(a, 54, y, { width: 200 }).text(b, 300, y, { width: 200, align: "right" });
      d.y = y + 20;
    };
    row("Date of loss", "Total incurred", true);
    if (c.losses.length === 0) row("No claims reported", usd(0));
    for (const x of c.losses) row(x.date!, usd(x.amount!));
  });
}

async function schedule(dir: string, s: Sample) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Locations");
  ws.addRow([`Schedule of locations and values: ${s.facts.businessName}`]).font = { bold: true, size: 13 };
  ws.addRow([FOOTER]);
  ws.addRow([]);
  ws.addRow(["Location", "Address", "State", "Construction", "Year built", "Area (sq ft)", "Sprinklers", "Building", "Contents", "Business income"]).font = { bold: true };
  for (const l of s.facts.locations)
    ws.addRow([l.id, l.address, l.state, l.construction ?? "", l.yearBuilt ?? "", l.areaSqFt, l.sprinklered ? "Yes" : "No", l.buildingValue, l.contentsValue, l.incomeValue]);
  // There is no total row, so the values have to be added up and compared with the application.
  [10, 38, 8, 26, 12, 14, 12, 16, 16, 18].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  for (const col of [6, 8, 9, 10]) ws.getColumn(col).numFmt = "#,##0";
  await wb.xlsx.writeFile(`${dir}/schedule.xlsx`);
}

const email = (s: Sample, date: string, subject: string, note: string) =>
  `From: ${s.broker.contact} <${s.broker.email}>\nTo: submissions@tarnfield.example.com\nDate: ${date}\nSubject: ${subject}\n\nHello,\n\n${note}\n\nRegards,\n${s.broker.contact}\n${s.broker.firm}\n`;

const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });

/** TF-1011: a letter instead of a form, two sheets, short construction codes. */
async function bottling(dir: string, s: Sample) {
  const f = s.facts;
  await pdf(`${dir}/hollis-verne-app.pdf`, "Request for Property and Liability Cover", (d) => {
    d.font("Helvetica").fontSize(11).text(
      `We write for ${f.businessName} (FEIN ${f.taxId}), whose main office is at ${s.address}. The company's business is the ${s.operations.toLowerCase()}. ` +
      `Cover is wanted from ${longDate(f.startDate!)}.\n\nThe client puts its total insured value at $14.2 million across the plant and the warehouse. ` +
      `Both property and general liability are requested.`, { lineGap: 5 });
  });
  await pdf(`${dir}/loss-run.pdf`, "Loss Run Report", (d) => {
    d.font("Helvetica").fontSize(11).text(`Policyholder: ${f.businessName}    Valued as of ${longDate(f.claims!.asOf!)}`).moveDown();
    f.claims!.losses.forEach((x, i) => d.text(`Claim ${i + 1}. Loss on ${longDate(x.date!)}. Paid and reserved: ${usd(x.amount!)}.00. Status: closed.`).moveDown(0.5));
  });
  const wb = new ExcelJS.Workbook();
  for (const l of f.locations) {
    const ws = wb.addWorksheet(l.id);
    const rows: [string, string | number][] = [
      ["Site", l.address], ["State", l.state!], ["Constr. code", l.construction!], ["Year constructed", l.yearBuilt!], ["Square footage", l.areaSqFt!],
      ["Sprinklers", l.sprinklered ? "Full" : "None"], ["Bldg value", l.buildingValue!], ["Contents and stock", l.contentsValue!], ["BI / extra expense", l.incomeValue!],
    ];
    rows.forEach((r, i) => (ws.getRow(i + 3).values = [undefined, ...r] as ExcelJS.CellValue[]));
    ws.getColumn(2).width = 22;
    ws.getColumn(3).width = 34;
  }
  await wb.xlsx.writeFile(`${dir}/SOV Hollis Verne.xlsx`);
}

/** TF-1012: values in thousands, with a total row. */
async function furniture(dir: string, s: Sample) {
  await application(dir, s);
  await claims(dir, s);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("SOV");
  ws.addRow(["Statement of values (all dollar amounts in $000s)"]).font = { bold: true };
  ws.addRow([]);
  ws.addRow(["#", "Address", "St", "Construction", "Built", "Sq ft", "Sprinklered", "Bldg", "Cont", "BI"]).font = { bold: true };
  for (const l of s.facts.locations)
    ws.addRow([l.id, l.address, l.state, l.construction, l.yearBuilt, l.areaSqFt, "Y", l.buildingValue! / 1000, l.contentsValue! / 1000, l.incomeValue! / 1000]);
  ws.addRow(["Total", "", "", "", "", "", "", s.facts.statedTiv! / 1000]);
  ws.getColumn(2).width = 30;
  ws.getColumn(4).width = 18;
  await wb.xlsx.writeFile(`${dir}/schedule.xlsx`);
}

for (const s of samples) {
  const dir = `samples/files/${s.id}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/email.txt`, email(s, s.facts.receivedDate, `New submission: ${s.facts.businessName}`, s.note));
  if (s.id === "TF-1011") await bottling(dir, s);
  else if (s.id === "TF-1012") await furniture(dir, s);
  else {
    await application(dir, s);
    await claims(dir, s);
    await schedule(dir, s);
  }
  if (s.reply) {
    const replyDir = `samples/replies/${s.id}`;
    const updated = { ...s, facts: { ...s.facts, ...s.reply.facts } };
    await mkdir(replyDir, { recursive: true });
    await writeFile(`${replyDir}/broker-reply.txt`, email(s, "2026-12-31", `Re: Information needed: ${s.facts.businessName}`, s.reply.note));
    if (s.reply.file === "application.pdf") await application(replyDir, updated);
    if (s.reply.file === "claims-history.pdf") await claims(replyDir, updated);
    if (s.reply.file === "schedule.xlsx") await schedule(replyDir, updated);
  }
}
console.log(`Wrote ${samples.length} submissions to samples/files`);
