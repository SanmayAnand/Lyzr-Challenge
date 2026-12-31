// Writes each sample submission as the files a broker would send.
import { createWriteStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { finished } from "node:stream/promises";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { drawPages } from "../lib/ocr.ts";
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

/** Letters in a handwriting font, each a little out of place. It imitates handwriting, but real handwriting is harder. */
let byHand = false;
function handwrite(d: PDFKit.PDFDocument, value: string, x: number, y: number) {
  d.font("C:/Windows/Fonts/Inkfree.ttf").fillColor("#1b2a6b");
  let seed = [...value].reduce((n, c) => n + c.charCodeAt(0), 11);
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  for (const c of value) {
    d.fontSize(14 + next() * 2);
    d.save().rotate(next() * 9, { origin: [x, y + 8] }).text(c, x, y + next() * 2.4, { lineBreak: false }).restore();
    x += d.widthOfString(c) + 0.4 + next() * 0.8;
  }
  d.x = 54;
  d.y = y + 17;
}

function field(d: PDFKit.PDFDocument, label: string, value: string) {
  const y = d.y;
  d.font("Helvetica").fontSize(9).fillColor("#555").text(label, 54, y, { width: 170 });
  const labelEnd = d.y;
  if (byHand) handwrite(d, value, 230, y - 4);
  else d.fontSize(10.5).fillColor("#000").text(value, 230, y, { width: 328 });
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
    field(d, "Coverage requested", byHand ? "Property and general liability" : "Property (building, contents, business income) and general liability");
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
      if (byHand && !bold) {
        handwrite(d, a, 54, y - 4);
        handwrite(d, b, 440, y - 4);
      } else d.text(a, 54, y, { width: 200 }).text(b, 300, y, { width: 200, align: "right" });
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

/** Schedule as a PDF table, with the heading repeated on every page. */
async function pdfSchedule(file: string, s: Sample, rowsPerPage: number, { pageNames, roofs }: { pageNames?: string[]; roofs?: number[] } = {}) {
  const d = new PDFDocument({ size: "LETTER", layout: "landscape", margin: 40, info: { CreationDate: new Date("2026-12-31T00:00:00Z") } });
  const out = createWriteStream(file);
  d.pipe(out);
  const columns: [string, number][] = [["No.", 26], ["Address", roofs ? 140 : 158], ["State", 36], ["Construction", roofs ? 96 : 128], ["Built", 38], ...(roofs ? [["New roof", 48] as [string, number]] : []), ["Sq ft", 50], ["Sprinklers", 58], ["Building", 72], ["Contents", 72], ["Income", 66]];
  s.facts.locations.forEach((l, i) => {
    if (i % rowsPerPage === 0) {
      if (i) d.addPage();
      d.font("Helvetica-Bold").fontSize(14).fillColor("#000").text(`Schedule of locations and values: ${s.facts.businessName}`, 40, 40);
      if (pageNames) d.font("Helvetica").fontSize(9).text(pageNames[i / rowsPerPage], 652, 45, { width: 100, align: "right", lineBreak: false });
      d.y = 78;
    }
    const line = (cells: string[], bold: boolean) => {
      const y = d.y;
      let x = 40;
      d.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9.5);
      cells.forEach((c, n) => { d.text(c, x, y, { width: columns[n][1], align: n > (roofs ? 7 : 6) ? "right" : "left", lineBreak: false }); x += columns[n][1] + 2; });
      d.moveTo(40, y + 17).lineTo(752, y + 17).lineWidth(0.4).strokeColor("#aaa").stroke();
      d.y = y + 24;
    };
    if (i % rowsPerPage === 0) line(columns.map((c) => c[0]), true);
    line([l.id, l.address, l.state!, l.construction!, String(l.yearBuilt), ...(roofs ? [String(roofs[i])] : []), l.areaSqFt!.toLocaleString("en-US"), l.sprinklered ? "Yes" : "No", usd(l.buildingValue!), usd(l.contentsValue!), usd(l.incomeValue!)], false);
  });
  d.end();
  await finished(out);
}

type Look = { turn?: 90 | 180; degrees: number; grain: number; paper: string; desk?: string; dim?: number; blur?: number; fax?: boolean; width?: number };
const scanLook: Look = { degrees: 0.5, grain: 9, paper: "#ffffff" };
const photoLook: Look = { degrees: -1.1, grain: 14, paper: "#e9e2d3", desk: "#5b5148", dim: 30 };
const faxLook: Look = { degrees: 1.3, grain: 95, paper: "#ffffff", fax: true, width: 1500 };
const poorLook: Look = { degrees: 3.2, grain: 26, paper: "#b9b09c", desk: "#2f2a25", dim: 70, blur: 1.6, width: 1400 };

/** Replaces a PDF with a picture of it, so there is no text left in the file. */
async function toPaper(dir: string, from: string, to: string, look: Look) {
  const image = await picture(`${dir}/${from}`, look);
  await rm(`${dir}/${from}`);
  if (to.endsWith(".jpg")) return writeFile(`${dir}/${to}`, image.jpeg);
  const size: [number, number] = [612, (612 * image.height) / image.width];
  const doc = new PDFDocument({ size, margin: 0, info: { CreationDate: new Date("2026-12-31T00:00:00Z") } });
  const out = createWriteStream(`${dir}/${to}`);
  doc.pipe(out);
  doc.image(image.jpeg, 0, 0, { width: size[0] });
  doc.end();
  await finished(out);
}

async function picture(file: string, look: Look) {
  const { createCanvas, loadImage } = await import("@napi-rs/canvas");
  const [page] = await drawPages(new Uint8Array(await readFile(file)), [1]);
  const source = await loadImage(page.png);
  const width = look.width ?? 1500;
  const canvas = createCanvas(width, Math.round((width * page.height) / page.width));
  const c = canvas.getContext("2d");
  c.fillStyle = look.desk ?? look.paper;
  c.fillRect(0, 0, canvas.width, canvas.height);
  if (look.blur) c.filter = `blur(${look.blur}px)`;
  c.translate(canvas.width / 2, canvas.height / 2);
  c.rotate((look.degrees * Math.PI) / 180);
  const size = look.desk ? 0.94 : 1;
  const [w, h] = [canvas.width * size, canvas.height * size];
  c.fillStyle = look.paper;
  c.fillRect(-w / 2, -h / 2, w, h);
  c.globalCompositeOperation = "multiply";
  c.drawImage(source, -w / 2, -h / 2, w, h);
  c.setTransform(1, 0, 0, 1, 0, 0);
  const pixels = c.getImageData(0, 0, canvas.width, canvas.height);
  let seed = 7; // The same grain every time, so the file never changes.
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const shade = (-(look.dim ?? 0) * ((i / 4) % canvas.width)) / canvas.width;
    const n = (seed / 2147483647 - 0.5) * 2 * look.grain + shade;
    for (let k = 0; k < 3; k++) {
      const v = Math.max(0, Math.min(255, pixels.data[i + k] + n));
      pixels.data[i + k] = look.fax ? (v > 165 ? 255 : 0) : v; // A fax has only black and white.
    }
  }
  c.putImageData(pixels, 0, 0);
  if (look.turn) {
    const [w2, h2] = look.turn === 90 ? [canvas.height, canvas.width] : [canvas.width, canvas.height];
    const turned = createCanvas(w2, h2);
    const t = turned.getContext("2d");
    t.translate(w2 / 2, h2 / 2);
    t.rotate((look.turn * Math.PI) / 180);
    t.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    return { jpeg: turned.toBuffer("image/jpeg", 72), width: w2, height: h2 };
  }
  return { jpeg: canvas.toBuffer("image/jpeg", look.fax ? 60 : 72), width: canvas.width, height: canvas.height };
}

/** TF-1020: another firm's forms. Buildings are columns, dates are American, and claims have three amounts each. */
async function castellan(dir: string, s: Sample) {
  const f = s.facts;
  const us = (d: string) => `${d.slice(5, 7)}/${d.slice(8)}/${d.slice(0, 4)}`;
  const box = (d: PDFKit.PDFDocument, x: number, y: number, w: number, label: string, value: string) => {
    d.rect(x, y, w, 40).lineWidth(0.7).strokeColor("#333").stroke();
    d.font("Helvetica").fontSize(7).fillColor("#333").text(label.toUpperCase(), x + 6, y + 5, { lineBreak: false });
    d.fontSize(11).fillColor("#000").text(value, x + 6, y + 19, { width: w - 10, lineBreak: false });
  };
  await pdf(`${dir}/CPG-101.pdf`, "Castellan Placement Group: Risk Summary", (d) => {
    box(d, 54, 100, 300, "Named insured", f.businessName!);
    box(d, 354, 100, 204, "FEIN", f.taxId!);
    box(d, 54, 140, 300, "Mailing address", s.address);
    box(d, 354, 140, 102, "Eff. date", us(f.startDate!));
    box(d, 456, 140, 102, "Exp. date", us(f.startDate!).replace("2027", "2028"));
    box(d, 54, 180, 300, "Nature of business", s.operations);
    box(d, 354, 180, 102, "Expiring TIV", "16,240,000");
    box(d, 456, 180, 102, "TIV this term", f.statedTiv!.toLocaleString("en-US"));
  });
  await pdf(`${dir}/CPG-140 property.pdf`, "Property Detail", (d) => {
    const line = (label: string, cells: string[], bold = false) => {
      const y = d.y;
      d.font("Helvetica-Bold").fontSize(9).fillColor("#000").text(label, 54, y, { lineBreak: false });
      cells.forEach((c, i) => d.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(9.5).text(c, 170 + i * 132, y, { lineBreak: false }));
      d.y = y + 21;
    };
    const each = (pick: (l: (typeof f.locations)[number], i: number) => string) => f.locations.map(pick);
    const n = (v: number | null) => v!.toLocaleString("en-US");
    line("", each((l) => l.id), true);
    line("Location", each((l) => l.address));
    line("ST", each((l) => l.state!));
    line("Const.", each((l) => l.construction!));
    line("Yr renovated", each((_, i) => ["2015", "2019", "2012"][i]));
    line("Yr built", each((l) => String(l.yearBuilt)));
    line("GFA (sf)", each((l) => n(l.areaSqFt)));
    line("Spk.", each((l) => (l.sprinklered ? "Full" : "None")));
    line("Bldg RC", each((l) => n(l.buildingValue)));
    line("BPP / stock", each((l) => n(l.contentsValue)));
    line("BI / EE", each((l) => n(l.incomeValue)));
  });
  await pdf(`${dir}/loss runs.pdf`, "Loss Experience", (d) => {
    d.font("Helvetica").fontSize(10).text(`Insured: ${f.businessName}     Valuation date: ${us(f.claims!.asOf!)}`).moveDown();
    const line = (cells: string[], bold = false) => {
      const y = d.y;
      cells.forEach((c, i) => d.font(bold ? "Helvetica-Bold" : "Helvetica").fontSize(10).text(c, 54 + i * 122, y, { width: 110, align: i ? "right" : "left", lineBreak: false }));
      d.y = y + 20;
    };
    line(["DOL", "Paid", "O/S reserve", "Total incurred"], true);
    const paid = [48_900, 41_600];
    f.claims!.losses.forEach((x, i) => line([us(x.date!), usd(paid[i]), usd(x.amount! - paid[i]), usd(x.amount!)]));
    line(["All years", usd(90_500), usd(30_750), usd(121_250)], true);
  });
}

/** Paper copies: ordinary documents turned into scans, faxes or photos. */
async function paper(dir: string, s: Sample) {
  await application(dir, s);
  await claims(dir, s);
  if (s.id === "TF-1013") {
    await schedule(dir, s);
    await toPaper(dir, "application.pdf", "application-scan.pdf", scanLook);
    await toPaper(dir, "claims-history.pdf", "claims-photo.jpg", photoLook);
  } else if (s.id === "TF-1017") {
    await schedule(dir, s);
    await toPaper(dir, "application.pdf", "application-scan.pdf", scanLook);
    await toPaper(dir, "claims-history.pdf", "claims-scan.pdf", scanLook);
  } else if (s.id === "TF-1018") {
    await schedule(dir, s);
    await toPaper(dir, "application.pdf", "application-scan.pdf", { ...scanLook, turn: 90 });
    await toPaper(dir, "claims-history.pdf", "claims-scan.pdf", { ...scanLook, turn: 180 });
  } else if (s.id === "TF-1014") {
    await pdfSchedule(`${dir}/schedule.pdf`, s, 8);
    await toPaper(dir, "application.pdf", "fax-application.pdf", faxLook);
    await toPaper(dir, "claims-history.pdf", "fax-claims.pdf", faxLook);
    await toPaper(dir, "schedule.pdf", "fax-schedule.pdf", faxLook);
  } else {
    await schedule(dir, s);
    await toPaper(dir, "application.pdf", "IMG_2291.jpg", poorLook);
    await toPaper(dir, "claims-history.pdf", "IMG_2292.jpg", poorLook);
  }
}

// Usage: npm run samples, or npm run samples -- TF-1013 for one.
const wanted = process.argv.slice(2);
const chosen = wanted.length ? samples.filter((s) => wanted.includes(s.id)) : samples;
for (const s of chosen) {
  const dir = `samples/files/${s.id}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/email.txt`, email(s, s.facts.receivedDate, `New submission: ${s.facts.businessName}`, s.note));
  if (s.id === "TF-1011") await bottling(dir, s);
  else if (s.id === "TF-1012") await furniture(dir, s);
  else if (["TF-1013", "TF-1014", "TF-1015", "TF-1017", "TF-1018"].includes(s.id)) {
    byHand = s.id === "TF-1017";
    await paper(dir, s);
    byHand = false;
  }
  else if (s.id === "TF-1019") {
    await application(dir, s);
    await claims(dir, s);
    await pdfSchedule(`${dir}/schedule.pdf`, s, 3, { pageNames: ["Page 1 of 3", "Page 3 of 3"] });
  }
  else if (s.id === "TF-1020") await castellan(dir, s);
  else if (s.id === "TF-1021") {
    await application(dir, s);
    await claims(dir, s);
    await pdfSchedule(`${dir}/schedule.pdf`, s, 8, { roofs: [2014, 1996] });
  }
  else if (s.id === "TF-1016") {
    await application(dir, s);
    await claims(dir, s);
    await pdfSchedule(`${dir}/schedule.pdf`, s, 5);
  }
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
    if (s.reply.file === "schedule.pdf") await pdfSchedule(`${replyDir}/schedule.pdf`, updated, 3, { pageNames: ["Page 1 of 3", "Page 2 of 3", "Page 3 of 3"] });
    if (s.reply.file === "schedule.xlsx") await schedule(replyDir, updated);
  }
}
console.log(`Wrote ${chosen.length} submissions to samples/files`);
