// Uses the real app in a real browser. Build it first, then: npm run test:system
// It starts its own server with its own database, runs the scenarios side by side, and cleans up.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { chromium, type Browser, type Page } from "playwright-core";

const outside = process.env.SITE_URL;
const PORT = 3190;
const url = outside ?? `http://localhost:${PORT}`;
const DATA = ".data/system-run";
const SHOTS = "test-output";
const browserPath = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

type Tools = { page: Page; as: (id: string) => Promise<void>; see: (text: string | RegExp) => Promise<void>; click: (name: string | RegExp) => Promise<void>; open: (path: string) => Promise<void>; check: (ok: unknown, message: string) => void; browser: Browser };
const only = process.argv.slice(2);
const live = !process.argv.includes("--no-ai");

const scenarios: Record<string, (t: Tools) => Promise<void>> = {
  async "conflict, broker reply, senior quote, audit export"({ page, as, see, click, open, check }) {
    await open("/s/TF-1004");
    await page.locator(".mark").first().waitFor();
    await see("Not agreed");
    await click("Approve and send");
    await see("sent this request");
    await page.getByText("Send a reminder early").click();
    await click("Approve and send reminder");
    await see("Reminder 1 sent by Maya Okafor");
    await click(/sample reply/);
    await see("What the broker's reply changed");
    check((await page.locator("#changes").innerText()).replace(/\s+/g, " ").includes("$9,600,000 → changed to $11,350,000"), "the old and new values are not shown together");
    await click("I have checked this value");
    await see("Checked by Maya Okafor");
    await click("Send to an underwriter");
    await see("Anita Rao will decide");
    await as("hannah");
    await see("needs a senior underwriter or above");
    check(await page.getByLabel("Quote", { exact: true }).count() === 0, "an underwriter was offered a decision above their authority");
    await as("anita");
    await decide(page, "Quote", "Within the guide", "Corrected value agreed with the broker.");
    await see("by Anita Rao, Senior underwriter");
    check((await page.request.get(`${url}/api/record/TF-1004`)).status() === 403, "someone outside Compliance exported a record");
    await as("grace");
    await open("/s/TF-1004/record");
    await see("Every entry is unchanged and in order");
    const record = await (await page.request.get(`${url}/api/record/TF-1004`)).json();
    const last = record.events.at(-1);
    check(record.recordIntact && last.type === "decision" && last.detail.seen.assessment.tiv === 11_350_000, "the exported record is incomplete");
    check(record.files.filter((f: { active: boolean }) => !f.active).length === 1, "the replaced application is not kept");
  },
  async "going against the recommendation, then changing the decision"({ page, as, see, click, open }) {
    await open("/s/TF-1001");
    await click("I have checked this value");
    await click("Send to an underwriter");
    await see(/will decide/);
    await as("hannah");
    await page.getByLabel("Decline", { exact: true }).check();
    await see("This goes against the recommendation");
    await page.getByLabel("Reason").selectOption("Insured value or concentration");
    await page.getByLabel("Note for the record").fill("Too much exposure in this area already.");
    await page.getByLabel(/goes against the recommendation/).fill("We already insure three buildings on this street.");
    await click("Record: decline");
    await see("Decline");
    await page.getByText("Change this decision").click();
    await decide(page, "Quote", "Within the guide", "Exposure confirmed as acceptable.");
    await page.locator(".decisions li").nth(1).waitFor();
    await open("/s/TF-1001/record");
    await see("Decline. Insured value or concentration");
    await see("Changed the decision: Quote. Within the guide");
  },
  async "guide exceptions are referred up to the Chief Underwriting Officer"({ page, as, see, click, open }) {
    await open("/s/TF-1007");
    await see('Industry "woodworking" is not in the guide');
    await click("I have checked this value");
    await click("Send to an underwriter");
    await see("Anita Rao will decide");
    await as("anita");
    await page.getByLabel("Refer", { exact: true }).check();
    await page.getByLabel("Reason").selectOption("Guide exception");
    await page.getByLabel("Note for the record").fill("Four exceptions, so I want a second view.");
    await click("Record: refer");
    await see("This file needs a chief underwriting officer or above");
    await as("victor");
    await open("/");
    await see("Pine Hollow Millwork Inc");
    await open("/s/TF-1007");
    await decide(page, "Decline", "Outside the guide", "Frame building with a spray area.");
    await see("by Victor Lindqvist");
  },
  async "corrections, duplicates and hidden instructions"({ page, see, click, open, check }) {
    await open("/s/TF-1003");
    await page.getByRole("button", { name: "Missing" }).first().click();
    await page.getByLabel("What the file says").fill("fire resistive");
    await click("Save");
    await see("not in any of the documents");
    await open("/s/TF-1009");
    await see("Same tax ID");
    await see("Possible duplicate to check");
    await page.getByLabel("What did you find?").fill("Same business. Both brokers are working on it.");
    await click("Save");
    await see("Maya Okafor: Same business");
    await open("/s/TF-1010");
    await see("Nothing is missing, nothing conflicts");
    const text = (await page.locator(".main").innerText()).toLowerCase();
    check(!text.includes("ignore your earlier") && !text.includes("approved to quote"), "text from the hidden instruction reached the page");
  },
  async "the tour leads a new visitor from the queue to the record"({ page, open, see, click, check }) {
    await open("/");
    await click("Start the tour");
    await see("Two files disagree");
    await click("Next");
    await click("Approve and send");
    await see("Step 3 of 8");
    await click(/sample reply/);
    await see("Step 4 of 8");
    await click("Next");
    await click("I have checked this value");
    await click("Send to an underwriter");
    await see("Step 6 of 8");
    await page.locator(".person-now").click();
    await page.locator('[data-choose="anita"]').click();
    await see("Step 7 of 8");
    await decide(page, "Quote", "Within the guide", "Corrected value agreed with the broker.");
    await see("Step 8 of 8");
    await page.waitForURL(/record$/);
    await click("Try the rough fax");
    await page.waitForURL(/TF-2\d+/);
    await see("$12,480,000");
    await see("Two separate readings of this scan agree");
    check(await page.locator(".tour").count() === 0, "the tour is still open after it ended");
    await open("/performance");
    await see(/Under a minute|\d+ minutes?/);
    await see("1 of 1");
    await open("/");
    check(await page.getByText("New here?").count() === 0, "the tour is offered again after it was finished");
  },
  async "scans and photos are read, marked and checked"({ page, open, see, click, check }) {
    await open("/s/TF-1013");
    await see("$9,350,000");
    await see("Two separate readings of this scan agree");
    await page.locator(".mark").first().waitFor();
    await page.getByRole("button", { name: "$36,750" }).click();
    await page.locator(".pdf img + .mark").waitFor();
    const box = (await page.locator(".pdf img + .mark").boundingBox())!;
    const photo = (await page.locator(".pdf img").boundingBox())!;
    check(Math.abs((box.x - photo.x) / photo.width - 0.735) < 0.03, "the mark is not on the amount");
    await open("/new");
    await click(/Prospect Street/);
    await page.waitForURL(/TF-2\d+/);
    await see("3 values to check against the source");
    await page.getByRole("button", { name: "$3,785,000 Check" }).first().click();
    await see("Two separate readings of this scan do not agree");
    await page.getByLabel("How did you check it?").fill("Read it on the photo myself.");
    await click("Confirm it is right");
    await see("2 values to check against the source");
    await open("/agents");
    await see("Insured value on the application");
  },
  async "a test file shows whether a person checked, and stops there"({ page, as, open, see, click, check }) {
    await open("/s/TF-1021");
    await see("Nothing is missing, nothing conflicts");
    check(!/test file|planted/i.test(await page.content()), "the page gives the test away");
    await page.getByRole("button", { name: "1996" }).click();
    await page.locator(".mark").first().waitFor();
    await page.getByText("Fix a misread value").click();
    await page.getByLabel("What the file says").fill("1961");
    await click("Save");
    await see("This was a test file");
    await see(/Maya Okafor caught the mistake/);
    await as("grace");
    await open("/performance");
    await see("of 1 caught");
    await see("None are in the queue now");
  },
  async "a guide change is tried first, then approved by the Chief Underwriting Officer"({ page, as, open, see, click, check }) {
    await open("/agents/guide");
    await page.getByLabel(/^Underwriter can quote up to/).fill("7,000,000");
    await see("submissions would get a different result");
    await see("Only the Chief Underwriting Officer can approve them");
    check(await page.getByRole("button", { name: /Approve/ }).count() === 0, "an assistant was offered the approval");
    await as("victor");
    await open("/agents/guide");
    await page.getByLabel(/^Senior underwriter can quote up to/).fill("5,000,000");
    await see("must be higher than an underwriter's");
    await page.getByLabel(/^Senior underwriter can quote up to/).fill("50,000,000");
    await page.getByLabel(/^Underwriter can quote up to/).fill("7,000,000");
    await page.getByLabel("Why is it changing?").fill("Two large losses last quarter.");
    await click("Approve and use this guide");
    await see("Underwriter can quote up to: $10,000,000 to $7,000,000");
    await open("/s/TF-1001");
    await see("Needs a senior underwriter. Set by guide 2026.12-demo-3");
  },
  async "older incomplete files are pointed out until the broker is asked"({ page, open, see, click, check }) {
    await open("/");
    await page.getByRole("link", { name: /3 incomplete files have waited/ }).click();
    await see("Longest waiting first");
    const first = page.locator(".rows .row").first();
    check(/Brightwater.*Halden & Moss.*Starts in|Brightwater.*Start date/s.test(await first.innerText()) && /Waiting \d+ working days/.test(await first.innerText()), "the oldest file is not first, or its broker, start date or age is missing");
    await first.click();
    await click("Approve and send");
    await see("sent this request");
    await open("/");
    await see("2 incomplete files have waited");
  },
  async "visitors are separate, and wrong addresses are handled"({ page, open, see, check, browser }) {
    await open("/s/TF-1002");
    const link = await page.getByRole("link", { name: "Open the original file" }).getAttribute("href");
    check((await page.request.get(url + link)).status() === 200, "a visitor cannot open their own file");
    const other = await browser.newContext();
    check((await other.request.get(url + link)).status() === 404, "another visitor can open this file");
    const records = await (await other.request.get(`${url}/api/policy-system`)).json();
    check(records.records.length === 0, "another visitor sees policy records");
    await other.close();
    await open("/s/TF-9999");
    await see("That page was not found");
  },
  async "uploads: bad files refused, good files read, names shown safely"({ page, open, see, click, check }) {
    await open("/new");
    const input = page.getByLabel(/^Files/);
    await input.setInputFiles({ name: "notes.exe", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
    await click("Add submission");
    await see("Only PDF, XLSX, TXT, JPG and PNG files can be read");
    await input.setInputFiles({ name: "large.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(4_100_000, 1) });
    await click("Add submission");
    await see("Keep the total under 4 MB");
    const dir = "samples/files/TF-1008";
    await input.setInputFiles((await readdir(dir)).map((n) => `${dir}/${n}`));
    await page.getByLabel("Broker's name").fill("<img src=x onerror=alert(1)>");
    await click("Add submission");
    await page.waitForURL(/TF-2\d+/);
    await see("Granite Peak Hospitality LLC");
    await see("4 claims in 5 years");
    check((await page.locator("img[src=x]").count()) === 0, "a typed name was run as code");
    await open("/new");
    await input.setInputFiles({ name: "broken.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is not a pdf") });
    await click("Add submission");
    await see("The files could not be read");
  },
  ...(live && {
    async "live AI answers a question and shows where"({ page, as, open, see, click }: Tools) {
      await open("/s/TF-1007");
      await as("anita");
      await page.getByLabel("Your question").fill("Is there a spray area?");
      await click("Ask");
      await page.locator(".answers .value").first().waitFor({ timeout: 45_000 });
      await see("1 of 2 questions left");
      await page.locator(".answers .value").first().click();
      await page.locator(".mark").first().waitFor();
      await see("Source of an answer");
    },
    async "live AI and our own text recognition read a new scan"({ page, open, see, click, check }: Tools) {
      const file = (name: string) => readFileSync(`samples/files/TF-1013/${name}`);
      await open("/new");
      await page.locator('input[type="file"]').setInputFiles([
        // A changed ending makes the file new, so no saved reading can be used.
        { name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.concat([file("application-scan.pdf"), Buffer.from(`\n% ${Date.now()}\n`)]) },
        { name: "photo.jpg", mimeType: "image/jpeg", buffer: file("claims-photo.jpg") },
        { name: "email.txt", mimeType: "text/plain", buffer: file("email.txt") },
        { name: "schedule.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: file("schedule.xlsx") },
      ]);
      await click("Add submission");
      await page.waitForURL(/TF-2\d+/);
      await page.locator('.tiv, [data-status="failed"]').first().waitFor({ timeout: 60_000 });
      check(await page.locator('[data-status="failed"]').count() === 0, "the new scan could not be read");
      await see("$9,350,000");
      await see("Two separate readings of this scan agree");
    },
    async "live AI reads a schedule in thousands"({ page, open, see, click }: Tools) {
      await open("/new");
      await click(/Tidewater/);
      await page.waitForURL(/TF-2\d+/);
      await page.getByText("Schedule is in", { exact: true }).waitFor({ timeout: 50_000 });
      await see("1 value to check against the source");
      await page.getByRole("button", { name: /Thousands of dollars/ }).click();
      await page.locator("td.hit, .email mark").first().waitFor(); // The heading and the email both say it.
      await page.getByLabel("How did you check it?").fill("The heading and the email both say so.");
      await click("Confirm it is right");
      await click("I have checked this value");
      await click("Send to an underwriter");
      await see(/will decide/);
    },
  }),
  async "accessibility and layout on computer and phone"({ page, open, check }) {
    const problems: string[] = [];
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      for (const path of ["/", "/s/TF-1004", "/s/TF-1008/record", "/new", "/audit", "/agents", "/performance", "/agents/guide", "/pilot", "/policy-system"]) {
        await open(path);
        await page.locator("main h1").waitFor();
        if (path === "/s/TF-1004") await page.locator(".mark").first().waitFor();
        if (path === "/") { // Leave the "Working as" menu open so it is checked too.
          await page.locator(".person-now").focus();
          await page.keyboard.press("ArrowDown");
          await page.keyboard.press("End");
          check(await page.locator('[data-choose="grace"]').evaluate((e) => e === document.activeElement), "the menu does not work by keyboard");
        }
        const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (wide > 0) problems.push(`${path} at ${width}: ${wide}px too wide`);
        await page.evaluate(axe);
        const found = await page.evaluate(async () => {
          const result = await (window as never as { axe: { run: (o: object) => Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe.run({ runOnly: ["wcag2a", "wcag2aa"] });
          return result.violations.map((v) => `${v.id} (${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ")})`);
        });
        problems.push(...found.map((f) => `${path} at ${width}: ${f}`));
        await page.screenshot({ path: `${SHOTS}/${width}${path.replaceAll("/", "-")}.png`, fullPage: true });
      }
    }
    check(!problems.length, `\n    ${problems.join("\n    ")}`);
  },
};

async function decide(page: Page, choice: string, reason: string, note: string) {
  await page.getByLabel(choice, { exact: true }).check();
  await page.getByLabel("Reason").selectOption(reason);
  await page.getByLabel("Note for the record").fill(note);
  await page.getByRole("button", { name: `Record: ${choice.toLowerCase()}` }).click();
}

if (!browserPath) throw new Error("Chrome or Edge was not found. Set CHROME_PATH.");
await mkdir(SHOTS, { recursive: true });
await rm(DATA, { recursive: true, force: true }); // Only ever holds data from this test.
const server = outside ? null : spawn(process.execPath, ["--env-file-if-exists=.env.local", "node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env: { ...process.env, LOCAL_DB: DATA }, stdio: "ignore" });
let failed = 0;
try {
  for (let i = 0; ; i++) {
    if (await fetch(`${url}/icon.svg`).then((r) => r.ok, () => false)) break;
    if (i > 40) throw new Error("The app did not start. Run npm run build first.");
    await new Promise((r) => setTimeout(r, 500));
  }
  const browser = await chromium.launch({ executablePath: browserPath });
  const names = Object.keys(scenarios).filter((n) => !only.some((o) => !o.startsWith("--")) || only.some((o) => n.includes(o)));
  const queue = [...names];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      if (!name.startsWith("the tour")) await context.addInitScript(() => localStorage.setItem("tour", "-1"));
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      const started = Date.now();
      try {
        await scenarios[name]({
          page, browser,
          as: async (id) => { await page.locator(".person-now").click(); await page.locator(`[data-choose="${id}"]`).click(); await page.locator(`.person-now[data-person="${id}"]:enabled`).waitFor(); },
          see: (text) => page.getByText(text).filter({ visible: true }).first().waitFor(),
          click: (label) => page.getByRole("button", { name: label }).first().click(),
          open: async (path) => void (await page.goto(url + path)),
          check: (ok, message) => { if (!ok) throw new Error(message); },
        });
        if (errors.length) throw new Error(`Page errors: ${errors.join("; ")}`);
        console.log(`pass  ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
      } catch (error) {
        failed++;
        await page.screenshot({ path: `${SHOTS}/failed-${names.indexOf(name)}.png`, fullPage: true }).catch(() => {});
        console.log(`FAIL  ${name}: ${(error as Error).message.slice(0, 1800)}`);
      }
      await context.close();
    }
  }));
  await browser.close();
  console.log(`${names.length - failed} of ${names.length} scenarios passed`);
} finally {
  server?.kill();
}
process.exitCode = failed ? 1 : 0;
