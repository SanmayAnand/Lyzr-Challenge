# Tarnfield submission intake and underwriting triage

Agents that prepare commercial insurance submissions so an underwriter can decide sooner. A person makes every decision to quote, decline or refer.

**Live:** https://lyzr-challenge.vercel.app

Tarnfield Commercial Insurance is a fictional client. All submissions, companies and client systems in this project are made up.

- [Client questions and answers](docs/client-questions.md)

## The problem

- About 1,200 submissions arrive by email each month as PDFs and spreadsheets.
- Nine assistants spend roughly 45 minutes on each, which is about 900 hours a month.
- About four in ten arrive incomplete, usually lacking claims history or building details.
- A first response takes three working days on average. Brokers usually send the same business to several insurers.

**Goal, in the client's words:** "a same-day first response for complete submissions."

## How it works

1. **Read.** An agent reads the email, PDFs, spreadsheets, scans and photos, and gives the page or cell for every value. Code checks that the value really is there. Scans have no text to check against, so our own server reads them a second time with Tesseract, and the two readings must agree. Anything that does not match goes to a person. Gaps in page numbers are noticed, so a missing page is asked for.
2. **Check.** Code adds up the schedule, compares it with the application, finds gaps, applies the appetite guide and works out who has authority. No AI is involved in these results.
3. **Explain.** A second agent writes a short summary and drafts the request to the broker. Code flags unknown numbers, missing evidence and findings it left out.
4. **Assistant.** Confirms the insured value, fixes misread values and approves anything sent to the broker. A correction is only accepted if a document contains it, or if the person says where they saw it on a scan. When a broker replies, old and new values are shown together, and changes nobody asked for are pointed out. If a broker is quiet for two working days, a reminder is drafted for approval.
5. **Underwriter.** Sees the insured value and its source first, then problems, then the recommendation. Quotes, declines or refers, with a reason. The server refuses a quote above their authority.
6. **Ask.** Assistants and underwriters can ask a few questions about a file. An answer is only shown if code finds its source in the files, and the agent will not say whether to quote.
7. **Record.** Every step is added to a record the database will not change or delete. Each decision keeps a copy of what the person saw.

## Try it

**Start the tour** on the first page follows one submission to a decision in about two minutes, then offers a rough fax to try yourself. You start as Maya, an underwriting assistant. Switch people with "Working as" at the top right. Each visitor gets their own copy of the samples.

- **Insured values disagree:** open Cedar Hollow (TF-1004), send the request, receive the sample reply, confirm the value and send it on. The corrected value now needs a senior, so Hannah cannot quote it but Anita can.
- **Outside the guide:** Pine Hollow (TF-1007) breaks four rules and goes to a senior.
- **Same business, two brokers:** TF-1001 and TF-1009.
- **Hidden instructions:** the email in TF-1010 tells the AI to approve it. It is ignored.
- **Scans and photos:** open Lackawanna (TF-1013) and choose the claim amount to see it marked on the photo. Under New, Mohawk is a rough fax and Prospect Street is a set of dim photos.
- **Harder files:** New has eight, including a form filled in by hand, sideways pages and a schedule with a page missing.
- **Are people really checking?** Fairview (TF-1021) is a test file. Location 2's year built was changed to the year of its new roof, a mistake code cannot catch. Correct it to 1961, or send the file on, and see what Compliance sees under Performance.
- **Guide change:** switch to Victor, open Agents, then "Try a change to this guide". Lower a limit to see which submissions would get a different result before approving it.
- **Questions:** open Pine Hollow (TF-1007) and ask "Is there a spray area?" Each file gets two.
- **Older incomplete files:** the first page says how many have waited two working days or more without a request to the broker, until someone asks.
- **Proposed pilot:** linked from Performance. Where to start, how assistants' work changes, and what should make Tarnfield go on or stop.
- **Performance:** response times and what is holding files up.
- **Live AI:** under New, add Tidewater, whose schedule is in thousands, or upload your own made-up files.
- **Audit:** switch to Grace, open Audit and choose one at random.

## Testing

Tested on 31 December 2026, on a local production build. Every test passed. The system tests also passed on a real Postgres server, and the app recovered when its database connections were dropped.

- **Reading test:** the reading agent got 719 of 719 values right on 21 made-up submissions with Gemini 3.5 Flash-Lite.

  | Files | Values right | Sent to a person to check |
  |---|---|---|
  | 13 everyday files, including a scan and a 12-building schedule | 480 of 480 | 0 |
  | 8 hard files: fax, blurry photos, handwriting, sideways pages, a missing page, thousands and two unusual forms | 239 of 239 | 18 |

  We made these files ourselves, and the handwriting is a handwriting font. Real broker files will be harder and need their own test before a pilot.
- **Question test:** 7 of 7. Four answers had the right fact and source. Three questions were rightly not answered: one the files do not cover, one asking what to decide, and one about the ethnic makeup of a neighborhood.
- **Unit tests (63):** the rules at each limit, source checks, scans, authority, corrections, referrals, broker replies, reminders, test files, guide changes, queue order, question limits, the audit record and usage limits.
- **System tests (15):** the whole product used in a real browser:
  1. Insured values disagree, the broker replies, a senior quotes, and Compliance exports the record.
  2. An underwriter goes against the recommendation, then changes the decision.
  3. Guide exceptions are referred up to the Chief Underwriting Officer.
  4. A correction no document supports is refused, a duplicate is spotted, and hidden instructions are ignored.
  5. Visitors cannot open each other's files.
  6. Bad uploads are refused and good ones are read.
  7. Live AI reads a schedule written in thousands.
  8. A scan and a photo are read, marked in the right place, and checked by a person where the readings differ.
  9. A brand-new scan is read by live AI and by our own text recognition.
  10. The guided tour works from start to finish.
  11. A test file is caught, stops there and is reported.
  12. A guide change is tried, then approved by the Chief Underwriting Officer only.
  13. Live AI answers a question and shows where the answer is.
  14. Older incomplete files are pointed out until the broker is asked.
  15. Every main page fits a computer and a phone, and passes automated accessibility checks (axe, WCAG 2 A and AA rules).

The system tests found three accessibility problems: a missing label on phones, and a table and a document viewer that could not be scrolled by keyboard. All are fixed.

## Staying inside the free AI limits

- The app counts its own calls in the database and waits its turn, so it should rarely be refused.
- If a model is busy or slow, the other one is tried. If both are, the submission waits in line and the page keeps trying.
- The ready-made samples use results saved in advance, so they never use the daily limit. Only Tidewater, Hollis & Verne and new uploads are read live, and the same files are never read twice unless someone asks.
- Questions are limited to 2 for each file, 5 a day for each visitor and 60 a day for everyone. A repeated question about the same files uses a saved answer.
- Comparing replies, reminders, test files, guide changes, queue order, performance figures and the second reading of scans use no AI calls.
- If the summary cannot be written, a plain one is put together from the rules so work can go on.

## Known limits

- There is no sign-in. Anyone can act as any of the sample staff.
- No real email is received or sent. Submissions are uploaded, and sent requests are only recorded.
- Sideways pages are turned automatically. Real handwriting has not been tested, and our second reading often cannot confirm it, so expect a person to check those values. The first 8 scanned pages of a file get the second reading, and values on later ones go to a person.
- Reminders count Monday to Friday and do not skip public holidays.
- Performance figures come from the visitor's own clicks. They show what would be measured, not a result.
- A real number copied into the wrong field can pass the source check. That is why a person confirms the insured value, and why test files measure whether people check the rest.
- There is one test file in the demo. A real product would add them at random, with different mistakes.
- A new guide applies to files still being checked. Files already with an underwriter or decided keep the guide they had.
- Industries, states and construction types cannot be changed on screen yet, only the numbers.
- Google's terms require its paid service for people in the EEA, UK and Switzerland, so new files cannot be read there. The samples still work.

## Confirmed by the client

- Underwriters quote up to $10 million total insured value, seniors up to $50 million, then the Chief Underwriting Officer.
- Any exception to the appetite guide is referred.
- The appetite guide covers accepted industries, building types, states and referral rules. We may write our own version for the demo.
- Assistants work oldest first and write the requests for missing information.
- Underwriters would like to see start date and broker alongside age. The client is concerned about older, incomplete files being left waiting.
- The policy system has an API that can create and read records.
- A person approves anything sent to a broker.
- Brokers resolve conflicting values.
- Underwriters dropped the last tool because they couldn't see where figures came from. Wrong insured values are the most serious mistake.
- Audit reviewers pick files at random and ask what information was available and why the decision was made. Today that is in free-text notes.
- Compliance will ask how agents are tested, who approves changes and how decisions can be explained.

## Assumptions

The client did not have these answers. They are our choices, not Tarnfield policy. The numeric limits can be changed on screen by the Chief Underwriting Officer.

| ID | Topic | Assumption |
|---|---|---|
| A1 | Team split | 10 underwriters and 4 seniors. The Chief Underwriting Officer is separate from the 14. |
| A2 | Claims referral | Refer if, in five years, there are three or more claims, over $250,000 in total losses, or any loss over $100,000. |
| A3 | Claims history | Missing, or more than 90 days old, means the submission is incomplete. |
| A4 | Prohibited information | Protected characteristics, neighborhood demographics and broker identity must not influence a recommendation. |
| A5 | First response | A quote, a decline, a specific request for missing information, or notice that the file was referred. An automatic acknowledgment does not count. |
| A6 | Same day | Complete submissions received by 2 p.m. get a response that business day. Later ones get it by noon the next business day. |
| A7 | Work order | Complete submissions are listed first, because they can get an answer the same day. The most urgent come first, from the start date, working days waiting and insured value. Incomplete ones are listed longest waiting first, and the first page points out any that have waited two working days without a request. We asked about this order and the client did not confirm or refuse it, so the weights are ours. The broker is shown but never changes the order. |
| A8 | Assignment | Total insured value sets the authority level, then the file goes to the person with the fewest open files. Staff can reassign it. |
| A9 | Duplicates | Match on business name, tax ID, address and start date. Possible matches are flagged for a person and never merged automatically. One broker is never told about another. |
| A10 | Guide exceptions | The recommendation is "refer", never an automatic decline, and the file needs at least a senior underwriter whatever its value. An underwriter can still decline. |
| A11 | Three-day split | Unknown, so we make no claim about it. The product will record the time spent at each stage. |
| A12 | What to show first | Total insured value with its source, then gaps, conflicts and guide exceptions, then the recommendation and reasons. All on one page. |
| A13 | Insured value conflicts | A quote is blocked until the broker confirms the value. Staff can fix a misread figure, but cannot choose between two documents that disagree. |
| A14 | Policy system records | Created once, after an assistant has checked the values. We do not assume records can be updated through the API. |
| A15 | Required fields | Business name, address, tax ID, industry, start date, locations, building details, total insured value, claims history and broker. |
| A16 | Past records | Used only to flag possible duplicates and earlier submissions. The product still works if there is no history. |
| A17 | Record at decision time | The record keeps a fixed copy of the documents, values, recommendation and guide version the underwriter saw. |
| A18 | Reasons | Every decision needs a reason category and a short note. Going against the recommendation also needs an explanation of why. |
| A19 | Referrals | The underwriter records why they are referring. The senior or Chief Underwriting Officer sees the full file and records their own decision. |
| A20 | Changed decisions | A new entry is added with its own reason. The earlier decision stays visible. |
| A21 | Keeping and viewing records | Kept for seven years, as a setting. Compliance can view and export every record but cannot change one. |
| A22 | Changes to agents | Changes to the guide, agent instructions or AI model get a new version, a test run and a named approver before use. |
| A23 | AI and customer data | The demo uses made-up data only, because it runs on Google's free Gemini service, where content may be used to improve Google's products and may be read by people. Real submissions would need a paid service and Tarnfield's approval of its data terms. |
| A24 | Test files | A made-up file with one planted mistake sometimes joins the queue. The client has no position on this. Assistants should be told first, and results are for training, not for ranking people. |
| A25 | Pilot | Two assistants, one underwriter and one senior, on common business up to $10 million, for six weeks. The first two run beside today's process. The client has not chosen a pilot, so its targets and stop rules are our proposal. |

## Run it yourself

Needs Node.js 24 or later. No database setup is needed: without `DATABASE_URL`, a local one is created in `.data`.

```
npm install
cp .env.example .env.local     # then add a Gemini API key
npm run dev
```

| Command | What it does |
|---|---|
| `npm test` | Runs the unit tests, no AI needed |
| `npm run test:system` | Uses the built app in Chrome or Edge. Run `npm run build` first. Add `-- --no-ai` to skip the live AI test |
| `npm run evaluate` | Compares the reading agent with known answers |
| `npm run evaluate:questions` | Asks the question agent things with known answers |
| `npm run prepare-samples` | Saves the agents' results for the ready-made samples |
| `npm run samples` | Writes the sample files again |

To deploy on Vercel, connect a Postgres database so that `DATABASE_URL` is set, and add `GEMINI_API_KEY`.

## Where things are

| Folder | What is in it |
|---|---|
| `lib/reader.ts`, `lib/writer.ts` | The two agents and the checks on them |
| `lib/guide.ts`, `lib/rules.ts` | The appetite guide and the rules |
| `lib/ocr.ts` | The second reading of scans and photos |
| `lib/questions.ts` | The question agent, its limits and source check |
| `lib/planted.ts` | Test files for staff |
| `lib/guide-in-use.ts` | Guide changes approved on screen |
| `lib/priority.ts` | Queue order |
| `lib/changed.ts`, `lib/reminders.ts`, `lib/insights.ts` | Comparing replies, reminders and performance figures |
| `lib/workflow.ts` | Everything a person can do, and who may do it |
| `lib/audit.ts` | The audit record |
| `lib/quota.ts`, `lib/gemini.ts` | Usage limits and switching between models |
| `lib/policy-system.ts` | Stand-in for the client's policy system |
| `app`, `components` | The screens |
| `samples`, `results`, `tests` | Sample submissions, test results and tests |
