/**
 * The appraisal rubric (Alfred, 26 Dec 2026: "generate a rubric based on the job responsibilities, include
 * attitude", "also include initiatives"). Pure. Each person gets their own: one criterion per job responsibility on
 * their staff page, plus the attitude and initiative criteria everyone shares. Every criterion is scored 1 to 10 against
 * five described levels (1–2, 3–4, 5–6, 7–8, 9–10).
 *
 * Made by rule, so an appraisal never waits for an AI login; an admin can edit it or have Claude rewrite the
 * job part (src/lib/appraisal-rubric-ai.ts) before the appraisal starts.
 */

export const MAX_JOB_CRITERIA = 10;
export const RUBRIC_SECTIONS = ["JOB", "ATTITUDE", "INITIATIVE"] as const;
export type RubricSection = (typeof RUBRIC_SECTIONS)[number];
export const SECTION_LABEL: Record<RubricSection, string> = { JOB: "Job responsibilities", ATTITUDE: "Attitude", INITIATIVE: "Initiatives" };

export interface Criterion {
  key: string;
  section: RubricSection;
  label: string;
  /** Relative to the other criteria of its section. */
  weight: number;
  /** What a score of 1–2, 3–4, 5–6, 7–8 and 9–10 looks like. */
  levels: string[];
}

type Levels = [string, string, string, string, string];

/** Kinds of work, told apart by the words of the responsibility; the first match wins. */
const KINDS: { match: RegExp; levels: Levels }[] = [
  {
    // Selling and promoting
    match: /\b(sales?|sell|market\w*|campaigns?|leads?|promot\w*|social media|seo|brochures?|business development|proposals?|quotations?)\b/i,
    levels: [
      "Little activity and no clear results; leads or campaigns are left without follow-up.",
      "Some activity, but results are below target and follow-up is patchy.",
      "Steady activity with results on target; leads and campaigns are followed up on time.",
      "Results above target; finds what works and improves it without being asked.",
      "Outstanding results that clearly grow the business; others copy the approach.",
    ],
  },
  {
    // Teaching and course content
    match: /\b(train(er|ers|ing)?|teach\w*|courseware|curricul\w*|lessons?|class(es)?|learners?|assessments?|courses?)\b/i,
    levels: [
      "Courses, materials or learner matters are often wrong, late or not ready.",
      "The basics are done, but errors, late work or complaints need regular follow-up.",
      "Courses, materials and learner matters are ready, accurate and on time.",
      "Consistently high quality with good feedback; problems are prevented early.",
      "Sets the standard: excellent feedback and lasting improvements to how courses are run.",
    ],
  },
  {
    // Books, claims, records and compliance
    match: /\b(account\w*|books?|bookkeeping|reconcil\w*|payroll|gst|tax|invoic\w*|payables?|receivables?|claims?|audits?|complian\w*|records?|filing|submissions?|grants?|reports?)\b/i,
    levels: [
      "Records or submissions are often wrong or late, putting the company at risk.",
      "Done, but with errors or missed dates that others have to correct.",
      "Accurate, complete and on time, with only small corrections needed.",
      "Reliably accurate and early; checks own work and spots problems before they matter.",
      "Error-free and always ahead of deadlines; has made the process faster or safer.",
    ],
  },
  {
    // Building and fixing systems
    match: /\b(build\w*|develop\w*|code|coding|fix\w*|apps?|software|systems?|websites?|it support|technical|deploy\w*|api|lms|tms|hrms|test\w*)\b/i,
    levels: [
      "Work often does not function or creates new faults; needs others to redo it.",
      "Works in simple cases, but is late or needs repeated fixes.",
      "Delivers working, tested results on time and fixes faults when reported.",
      "Dependable, well-tested work; finds and fixes causes, not just symptoms.",
      "Solves the hardest problems and leaves systems clearly better; others rely on the expertise.",
    ],
  },
  {
    // Serving people
    match: /\b(customers?|clients?|enquir\w*|inquir\w*|support\w*|assist\w*|respond\w*|repl(y|ies)|reception|calls?|participants?)\b/i,
    levels: [
      "Requests are ignored or answered wrongly; complaints are common.",
      "Requests are answered, but slowly or only after reminders.",
      "Requests are answered correctly, politely and on time.",
      "Quick and thorough; anticipates what people need and follows through.",
      "People ask for this person by name; service has clearly improved because of them.",
    ],
  },
  {
    // Running and coordinating
    match: /\b(manag\w*|coordinat\w*|organi[sz]\w*|schedul\w*|plan\w*|lead|oversee|supervis\w*|administ\w*|arrang\w*|logistics|operations?)\b/i,
    levels: [
      "Tasks are missed or clash; others have to step in to keep things running.",
      "Keeps up on quiet days, but things slip when it is busy.",
      "Well organised: tasks run as planned and the right people are kept informed.",
      "Runs smoothly even when busy; sees problems early and adjusts the plan.",
      "Runs exceptionally well and has made the work simpler for everyone.",
    ],
  },
];

const GENERAL: Levels = [
  "Rarely done to the required standard; needs constant follow-up.",
  "Partly done; quality or timing often falls short and reminders are needed.",
  "Done to the required standard and on time, with normal supervision.",
  "Done well and early; needs little supervision and improves the work.",
  "Outstanding and consistent; a model for others, with clear benefit to the company.",
];

export const levelsFor = (text: string): string[] => [...(KINDS.find((k) => k.match.test(text))?.levels ?? GENERAL)];

/** "Other duties …" is not something a person can be rated on. */
const isCatchAll = (line: string) => /^(any\s+)?other\s+(ad[\s-]?hoc\s+)?(duties|tasks|work)\b|^ad[\s-]?hoc\b/i.test(line);

/** For someone with no job responsibilities on file. */
const FALLBACK_JOB: { label: string; levels: Levels }[] = [
  { label: "Job knowledge and skills", levels: [
    "Lacks the basic knowledge the job needs.", "Knows part of the job; often needs help with routine work.", "Has the knowledge and skills to do the job well.",
    "Strong knowledge; handles difficult work and helps others.", "An expert whom the whole team turns to.",
  ] },
  { label: "Quality of work", levels: [
    "Work is often wrong and has to be redone.", "Work needs frequent checking and correction.", "Work is accurate and complete, with only small corrections.",
    "Work is consistently of high quality and checked before it is handed over.", "Work is of outstanding quality and sets the standard.",
  ] },
  { label: "Productivity and meeting deadlines", levels: [
    "Deadlines are usually missed.", "Deadlines are met only with reminders.", "Expected work is finished on time.", "Finishes more than expected, ahead of time.", "Exceptional output without loss of quality.",
  ] },
];

export function jobCriteria(responsibilities: readonly string[]): Criterion[] {
  const lines = Array.from(new Set(responsibilities.map((r) => r.trim().replace(/^[-•*]\s*/, "")).filter((r) => r && !isCatchAll(r)))).slice(0, MAX_JOB_CRITERIA);
  const source = lines.length ? lines.map((label) => ({ label, levels: levelsFor(label) })) : FALLBACK_JOB;
  return source.map((c, i) => ({ key: `job${i + 1}`, section: "JOB", label: c.label, weight: 1, levels: [...c.levels] }));
}

const attitude = (key: string, label: string, levels: Levels): Criterion => ({ key, section: "ATTITUDE", label, weight: 1, levels });
const initiative = (key: string, label: string, levels: Levels): Criterion => ({ key, section: "INITIATIVE", label, weight: 1, levels });

export const DEFAULT_ATTITUDE: Criterion[] = [
  attitude("ownership", "Ownership and responsibility", [
    "Avoids responsibility and blames others when things go wrong.",
    "Does what is asked, but leaves problems for others to find.",
    "Takes responsibility for own work and sees it through.",
    "Owns results, admits mistakes early and puts them right.",
    "Takes ownership beyond own job whenever the company needs it.",
  ]),
  attitude("teamwork", "Teamwork and respect", [
    "Is rude or uncooperative; harms the team.",
    "Works with others only when told to, or is sometimes difficult.",
    "Is respectful, cooperative and shares information.",
    "Helps colleagues readily and handles disagreements well.",
    "Brings the team together and lifts how everyone works.",
  ]),
  attitude("learning", "Willingness to learn", [
    "Resists change, feedback and new ways of working.",
    "Accepts feedback, but seldom acts on it.",
    "Acts on feedback and learns what the job needs.",
    "Asks for feedback and learns new skills without being told to.",
    "Masters new skills quickly and teaches others.",
  ]),
  attitude("reliability", "Reliability and punctuality", [
    "Is often late or absent without telling anyone, or misses commitments.",
    "Is sometimes late or needs reminders to keep commitments.",
    "Is punctual and keeps commitments. Approved leave and MC do not count against this.",
    "Is always dependable and gives early notice when plans change.",
    "Can be relied on completely, also under pressure.",
  ]),
  attitude("integrity", "Professionalism and integrity", [
    "Has broken company rules or acted dishonestly.",
    "Is careless with rules, confidential information or conduct.",
    "Is honest, follows company rules and keeps information confidential.",
    "Shows sound judgement and represents the company well.",
    "Is a role model whose judgement others trust.",
  ]),
];

export const DEFAULT_INITIATIVE: Criterion[] = [
  initiative("ideas", "New ideas and improvements", [
    "Never suggests improvements, or blocks those of others.",
    "Points out problems, but seldom offers a solution.",
    "Suggests useful improvements to own work from time to time.",
    "Regularly proposes improvements and carries them out.",
    "Started an initiative this year that clearly benefited the company.",
  ]),
  initiative("proactive", "Acts without being asked", [
    "Waits to be told, even for routine work.",
    "Starts work only after reminders.",
    "Gets on with own work and asks for the next task when done.",
    "Sees what needs doing and does it before being asked.",
    "Takes on important work nobody assigned and sees it through.",
  ]),
  initiative("tools", "Better ways of working, AI included", [
    "Avoids new tools and keeps to slow ways of working.",
    "Uses new tools only when made to.",
    "Uses the company's tools, AI included, properly in daily work.",
    "Finds and uses better tools or automation to save time.",
    "Has introduced a new way of working that others now use.",
  ]),
];

/** The criteria everyone shares. */
export const DEFAULT_SHARED: Criterion[] = [...DEFAULT_ATTITUDE, ...DEFAULT_INITIATIVE];

export const buildRubric = (responsibilities: readonly string[], shared: readonly Criterion[] = DEFAULT_SHARED): Criterion[] =>
  [...jobCriteria(responsibilities), ...shared.map((c) => ({ ...c, levels: [...c.levels] }))];

/** What is wrong with a rubric someone edited; empty when it can be used. */
export function rubricProblems(rubric: readonly Criterion[]): string[] {
  const out: string[] = [];
  for (const section of RUBRIC_SECTIONS) {
    if (!rubric.some((c) => c.section === section)) out.push(`Add at least one criterion under ${SECTION_LABEL[section]}.`);
  }
  if (new Set(rubric.map((c) => c.key)).size !== rubric.length) out.push("Two criteria have the same key.");
  for (const c of rubric) {
    const name = c.label.trim() || "A criterion";
    if (!c.label.trim()) out.push("Every criterion needs a name.");
    if (c.levels.length !== 5 || c.levels.some((l) => !l.trim())) out.push(`${name}: describe all five levels.`);
    if (!Number.isInteger(c.weight) || c.weight < 1 || c.weight > 10) out.push(`${name}: the weight is a whole number from 1 to 10.`);
  }
  return Array.from(new Set(out));
}
