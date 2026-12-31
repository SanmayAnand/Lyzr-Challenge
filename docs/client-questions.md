# Client questions and answers

Every question sent to Dana Whitfield (Head of Underwriting Operations, answered by the challenge's AI agent), with the answer word for word. The brief allows five questions.

**Used: 5 of 5.** The question box cuts off at about 600 characters.

| # | Topic | Status |
|---|---|---|
| 1 | Rules and authority | Answered |
| 2 | Daily work | Answered |
| 3 | Policy system and agent limits | Answered |
| 4 | Audit and compliance | Answered |
| 5 | Queue order, test files and pilot | Answered |

## Question 1: Rules and authority

**Asked**

> What rules decide whether a submission is quoted, declined or referred? Please include:
> - preferred, restricted and prohibited business classes and states
> - property value limits and claims history thresholds
> - the authority levels among your 14 underwriters, and what forces a referral
> - any information that must not influence a recommendation

**Answer**

> Our 22-page appetite guide lists accepted industries, building types and states, and what must be referred; write your own version for the demo. Underwriters quote up to $10 million total insured value, seniors $50 million, then the Chief Underwriting Officer. Any guide exception is referred. I don't have claims thresholds, the underwriter split or prohibited information. What would you assume?

**What we took from it**
- Authority depends on total insured value: up to $10 million, up to $50 million, then the Chief Underwriting Officer.
- Any exception to the guide is referred.
- We write the demo appetite guide ourselves. It covers industries, building types, states and referral rules.
- Not known: claims thresholds, underwriter split, prohibited information. See assumptions A1 to A4 in the README.

## Question 2: Daily work

**Asked**

> How does a submission get from inbox to first response today? Roughly how do the three days split between waiting, keying, chasing brokers and underwriter review? What share arrive incomplete, and what is usually missing? What gets worked on first, and who assigns the underwriter? How do you spot duplicates, or the same business from two brokers? What counts as a first response, and what improvement would make this a success? We'll assume 10 underwriters and 4 seniors, and referral for 3+ claims, over $250,000 total losses or any loss over $100,000 in five years. Is that reasonable?

**Answer**

> Assistants spend roughly 45 minutes per submission, oldest first, and write requests for missing information. About four in ten arrive incomplete, usually lacking claims history or building details. Success is a same-day first response for complete submissions. I don't have the three-day split, underwriter assignment, duplicate handling or a first-response definition, and can't confirm your figures. What would you assume for those?

**What we took from it**
- The success measure is a same-day first response for complete submissions.
- 1,200 submissions at 45 minutes is about 900 assistant hours a month, or 100 hours for each of the nine assistants.
- About 480 submissions a month arrive incomplete. Claims history and building details are the gaps to detect first.
- Work is done oldest first, so a complete submission waits behind incomplete ones.
- Our claims thresholds and 10/4 split were not confirmed. They stay assumptions.
- Not known: three-day split, assignment, duplicates, first-response definition. See assumptions A5 to A9 in the README.

## Question 3: Policy system and agent limits

**Asked**

> How should our product work with your policy system and your team? Does the system accept an API, a file import or only manual keying, and which fields must be in it before a decision? May agents create records or email brokers for missing information, or must a person approve each one? When documents disagree on values, who resolves it, and which document normally wins? Should underwriters see the recommendation first, or the facts first? What mistake would make your team stop using it? Can we read past submissions and policies from the system?

**Answer**

> The policy system's API can create and read records, but I don't know the required fields or how much history is available. A person should approve anything sent to brokers, and brokers resolve conflicting values. Underwriters dropped our last tool because they couldn't see where figures came from; wrong insured values are most serious. What would you propose showing first, and assume otherwise?

**What we took from it**
- The policy system has an API that can create and read records. Updating records was not mentioned, so we do not rely on it.
- A person approves anything sent to a broker.
- When documents conflict, the broker decides which value is right. Neither our agents nor Tarnfield staff pick one.
- The last tool failed because underwriters could not see where figures came from. Every figure must lead back to its source.
- A wrong insured value is the most serious mistake. It also decides who has authority to quote.
- Not known: required fields, available history, what to show first. See assumptions A12 to A16 in the README.

## Question 4: Audit and compliance

**Asked**

> What must each submission's record prove to regulators, internal audit and Compliance? What have they asked for that was slow or impossible to produce? What must an underwriter record when they disagree with the recommendation, or refer a file? How long are records kept, and who can see or export them? Are there rules on AI use, customer data leaving your systems, or decline wording? What would your Chief Underwriting Officer and Compliance lead each need to see to approve a pilot?

**Answer**

> Audit reviewers pick files at random and ask what information we had and why we decided; today that's free-text notes. Compliance will ask how agents are tested, who approves changes and how decisions can be explained. I don't have details on past audit problems, override records, retention, access, AI or data rules, or the Chief Underwriting Officer's requirements. What would you assume?

**What we took from it**
- Reviewers can pick any file, so every submission needs a full record, not only unusual ones.
- "What information we had" means at the time of the decision. The record keeps a fixed copy of what the underwriter saw.
- Free-text notes are today's weakness. Reasons need a set category as well as a note.
- Compliance has three questions: how agents are tested, who approves changes, and how decisions are explained. The product and the video should answer each one.
- Not known: past audit problems, override records, retention, access, AI and data rules, the Chief Underwriting Officer's requirements. See assumptions A17 to A23 in the README.

## Question 5: Queue order, test files and pilot

**Asked**

> We have a working product and three choices to check with you. 1) You work oldest first. We list complete files first, then sort by start date, days waiting and insured value. Would you keep that, or go back to oldest first? 2) We sometimes add a made-up file with one planted mistake, to see if assistants really check. Is that acceptable, and who should see the results? 3) For a first pilot, which broker, type of business or team would you start with, and what result would make you expand it or stop it?

**Answer**

> Underwriters would like to see start date and broker alongside age, and we want same-day responses for complete submissions. My concern is older, incomplete files being left waiting. I have no position on planted files, though assistants have asked how their work would change. We haven't chosen a pilot or its expand-or-stop measures. What would you propose for each? That was your fifth question. I look forward to the presentation.

**What we took from it**
- Every row in the queue shows the start date, broker and age.
- Older incomplete files must not be left waiting. The queue now points them out until the broker is asked, and lists incomplete files longest waiting first.
- Our order for complete files was not confirmed or refused. It stays an assumption (A7).
- Test files are neither approved nor refused. They stay an assumption (A24), and Tarnfield should agree to them first.
- Assistants want to know how their work would change. The Proposed pilot page answers that.
- There is no pilot plan yet, so we propose one (A25).
