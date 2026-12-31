import { guide } from "./guide.ts";
import { ANSWER_VERSION } from "./questions.ts";
import { READER_VERSION } from "./reader.ts";
import { WRITER_VERSION } from "./writer.ts";

/** What is in use now. Older versions stay in the git history. */
export const changes = [
  { version: guide.version, part: "Appetite guide and authority limits", what: "Guide exceptions need at least a senior underwriter. Added classes outside the guide and short construction codes.", testedBy: "Automated tests at every limit" },
  { version: READER_VERSION, part: "Reading agent", what: "Reads scans and photos. A second reading on our own server must agree, or a person checks the value. A schedule in thousands always needs a person to confirm it.", testedBy: "Every value compared with known answers" },
  { version: WRITER_VERSION, part: "Writing agent", what: "Totals come from code. The brief must cover every finding, and every number must come from the submission.", testedBy: "Checked for unknown numbers, missing evidence and left-out findings" },
  { version: ANSWER_VERSION, part: "Question agent", what: "Answers a few questions about one file. An answer is only shown if code finds its source. It will not advise on the decision.", testedBy: "Questions with known answers, and questions it must refuse" },
];
