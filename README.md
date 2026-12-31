# Tarnfield submission intake and underwriting triage

Agents that prepare commercial insurance submissions so an underwriter can decide sooner. A person makes every decision to quote, decline or refer.

**Status: in progress, not deployed.** The rules, sample submissions, reading agent and writing agent are written. The reading agent got all 291 fields right on our ten samples using Gemini 3.5 Flash-Lite. Those samples are clean and share one layout, so messier documents still need testing. There are no screens yet.

Tarnfield Commercial Insurance is a fictional client. All submissions, companies and client systems in this project are made up.

- [Client questions and answers](docs/client-questions.md)

## The problem

- About 1,200 submissions arrive by email each month as PDFs and spreadsheets.
- Nine assistants spend roughly 45 minutes on each, which is about 900 hours a month.
- About four in ten arrive incomplete, usually lacking claims history or building details.
- A first response takes three working days on average. Brokers usually send the same business to several insurers.

**Goal, in the client's words:** "a same-day first response for complete submissions."

## What it will do

1. Read the email and attachments, and link each extracted value to where it was found.
2. Find missing information and conflicts between documents, and draft the request to the broker.
3. Check the submission against the appetite guide and authority limits.
4. Give the underwriter a one-page summary with a recommendation and the reasons for it.
5. Record the decision, who made it and why, in a history that can be exported.

Agents read, compare and draft. Ordinary code applies the numeric limits and authority rules, so the same facts always give the same result.

## Confirmed by the client

- Underwriters quote up to $10 million total insured value, seniors up to $50 million, then the Chief Underwriting Officer.
- Any exception to the appetite guide is referred.
- The appetite guide covers accepted industries, building types, states and referral rules. We may write our own version for the demo.
- Assistants work oldest first and write the requests for missing information.
- The policy system has an API that can create and read records.
- A person approves anything sent to a broker.
- Brokers resolve conflicting values.
- Underwriters dropped the last tool because they couldn't see where figures came from. Wrong insured values are the most serious mistake.
- Audit reviewers pick files at random and ask what information was available and why the decision was made. Today that is in free-text notes.
- Compliance will ask how agents are tested, who approves changes and how decisions can be explained.

## Assumptions

The client did not have these answers. They are our choices, not Tarnfield policy. Thresholds will be settings, not fixed in code.

| ID | Topic | Assumption |
|---|---|---|
| A1 | Team split | 10 underwriters and 4 seniors. The Chief Underwriting Officer is separate from the 14. |
| A2 | Claims referral | Refer if, in five years, there are three or more claims, over $250,000 in total losses, or any loss over $100,000. |
| A3 | Claims history | Missing, or more than 90 days old, means the submission is incomplete. |
| A4 | Prohibited information | Protected characteristics, neighborhood demographics and broker identity must not influence a recommendation. |
| A5 | First response | A quote, a decline, a specific request for missing information, or notice that the file was referred. An automatic acknowledgment does not count. |
| A6 | Same day | Complete submissions received by 2 p.m. get a response that business day. Later ones get it by noon the next business day. |
| A7 | Work order | Complete submissions go first, then oldest first. Requests for missing information are drafted on arrival, so incomplete ones do not wait either. |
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

## Setup

Needs Node.js 24 or later.

```
npm install
npm run samples     # writes the sample submissions
npm test            # tests the rules and source checks, no AI needed
```

To run the reading agent, copy `.env.example` to `.env.local`, add a Gemini API key, then:

```
npm run evaluate -- TF-1001     # leave out the ID to run all ten
```
