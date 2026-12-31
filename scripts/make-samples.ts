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
  const d = new PDFDocument({ size: "LETTER", margin: 54, info: { Title: title } });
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
    for (const x of c.losses) row(x.date, usd(x.amount));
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

for (const s of samples) {
  const dir = `samples/files/${s.id}`;
  await mkdir(dir, { recursive: true });
  await writeFile(
    `${dir}/email.txt`,
    `From: ${s.broker.contact} <${s.broker.email}>\nTo: submissions@tarnfield.example.com\nDate: ${s.facts.receivedDate}\nSubject: New submission: ${s.facts.businessName}\n\nHello,\n\n${s.note}\n\nRegards,\n${s.broker.contact}\n${s.broker.firm}\n`,
  );
  await application(dir, s);
  await claims(dir, s);
  await schedule(dir, s);
}
console.log(`Wrote ${samples.length} submissions to samples/files`);
