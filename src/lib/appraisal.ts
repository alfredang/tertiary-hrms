/**
 * Annual appraisal, the rules (Alfred, 26 Dec 2026). Pure functions, no database, shared by the server, the
 * screens and the tests. Database side: src/lib/appraisal-store.ts (cycles) and appraisal-actions.ts (one appraisal).
 *
 *  1. Staff only: never interns, never the directors (as for probation), never part-time staff.
 *  2. The manager scores and signs → the staff member reviews it, adds feedback and signs → the manager signs
 *     off → the PDF is emailed to the staff member, Cc the manager.
 *  3. Every line of the person's own rubric (job responsibilities, attitude, initiatives) and every goal is
 *     scored 1 to 10. The aggregate score, also out of 10, is their weighted average; the rating is its band.
 *  4. A draft is seen by its author only.
 *  5. The recommendation (increment, bonus, promotion …) is for the directors only, is never in the PDF or an
 *     email, and changes no salary: that stays on the Compensation card.
 *  6. Dr Alfred Ang appraises Deepa, Danny, Jyoti, Marcus and Ang See Siang; Tan Soik Ching appraises everyone else.
 *  7. The forms go to the appraisers by themselves in the first week of January.
 */
import Decimal from "decimal.js";
import { addDays, formsDay } from "./appraisal-forms-day";
import { DEFAULT_SHARED, RUBRIC_SECTIONS, type Criterion, type RubricSection } from "./appraisal-rubric";
import { probationApplies, probationView, type ProbationPerson } from "./probation";

export const APPRAISAL_STATUSES = ["MANAGER_REVIEW", "STAFF_REVIEW", "SIGN_OFF", "COMPLETED"] as const;
export type AppraisalStatus = (typeof APPRAISAL_STATUSES)[number];
export type CycleStatus = "DRAFT" | "OPEN" | "CLOSED";

export const STATUS_LABEL: Record<AppraisalStatus, string> = {
  MANAGER_REVIEW: "Manager scores",
  STAFF_REVIEW: "Staff reviews and signs",
  SIGN_OFF: "Manager signs off",
  COMPLETED: "Completed",
};
export const statusLabel = (s: string): string => STATUS_LABEL[s as AppraisalStatus] ?? s;

export const MAX_SCORE = 10;
export const SCORES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
/** 1 to 10. "NA" = does not apply to this person; it is left out of the score. */
export type Score = number | "NA" | null;
/** The band a score falls in, matching the five described levels of the rubric: 1–2, 3–4, 5–6, 7–8, 9–10. */
export type Rating = 1 | 2 | 3 | 4 | 5;
export const RATINGS: Rating[] = [1, 2, 3, 4, 5];
export const bandOf = (score: number): Rating => Math.min(5, Math.max(1, Math.ceil(score / 2))) as Rating;
/** "7–8" for band 4. */
export const bandRange = (r: Rating): string => `${r * 2 - 1}–${r * 2}`;
export const RATING_LABEL: Record<Rating, string> = {
  1: "Unsatisfactory",
  2: "Needs improvement",
  3: "Meets expectations",
  4: "Exceeds expectations",
  5: "Outstanding",
};
export const ratingText = (r: number | null | undefined): string => (r && r >= 1 && r <= 5 ? RATING_LABEL[r as Rating] : "Not rated");

export interface Mark { rating: Score; comment: string }
export interface Goal {
  id: string;
  title: string;
  /** How we know it is done. */
  measure: string;
  /** Relative to the other goals. */
  weight: number;
  /** Agreed in last year's appraisal: the person cannot change it. */
  carried?: boolean;
}
export interface ReviewForm {
  marks: Record<string, Mark>;
  goalMarks: Record<string, Mark>;
  strengths: string;
  attitude: string;
  initiatives: string;
  improvements: string;
  development: string;
  /** Read by the directors only. */
  privateNote: string;
  nextGoals: Goal[];
}
export type Agreement = "AGREED" | "DISAGREED";
export interface StaffFeedback {
  answers: Record<string, string>;
  comment: string;
  agreement: Agreement | null;
}
export const emptyReview = (): ReviewForm => ({
  marks: {}, goalMarks: {}, strengths: "", attitude: "", initiatives: "", improvements: "", development: "", privateNote: "", nextGoals: [],
});
export const emptyFeedback = (): StaffFeedback => ({ answers: {}, comment: "", agreement: null });
export const AGREEMENT_LABEL: Record<Agreement, string> = { AGREED: "I agree with this appraisal", DISAGREED: "I do not agree with this appraisal" };

export const FEEDBACK_FIELDS = [
  { key: "strengths", label: "What they did well", hint: "Give examples from the year." },
  { key: "attitude", label: "Feedback on attitude", hint: "Ownership, teamwork, willingness to learn, reliability and professionalism." },
  { key: "initiatives", label: "Feedback on initiatives", hint: "What they started or improved this year, and what came of it." },
  { key: "improvements", label: "What to improve", hint: "Be specific about what should change." },
  { key: "development", label: "Training and development plan", hint: "Courses, coaching or new responsibilities for next year." },
] as const;

export interface Question { key: string; label: string }
export interface AppraisalTemplate {
  /** Share of the overall score, adding up to 100. */
  weights: { job: number; attitude: number; initiative: number; goals: number };
  /** The attitude and initiative criteria everyone shares. */
  shared: Criterion[];
  /** Asked of the staff member when they review it; all optional. */
  questions: Question[];
}
export const DEFAULT_TEMPLATE: AppraisalTemplate = {
  weights: { job: 50, attitude: 20, initiative: 15, goals: 15 },
  shared: DEFAULT_SHARED,
  questions: [
    { key: "achievements", label: "My main achievements this year" },
    { key: "initiatives", label: "Initiatives I started or took part in" },
    { key: "support", label: "Training or support I need next year" },
    { key: "career", label: "What I would like to do or take on next" },
  ],
};

export function templateProblems(t: AppraisalTemplate): string[] {
  const w = [t.weights.job, t.weights.attitude, t.weights.initiative, t.weights.goals];
  const total = w.reduce((a, b) => a + b, 0);
  const out: string[] = [];
  if (total !== 100) out.push(`The section weights must add up to 100 (now ${total}).`);
  if (total - t.weights.goals <= 0) out.push("Goals cannot be the whole score.");
  return out;
}

// ── Score ───────────────────────────────────────────────────────────────────

function average(items: { weight: number; rating: Score }[]): Decimal | null {
  const rated = items.filter((i): i is { weight: number; rating: number } => typeof i.rating === "number" && i.weight > 0);
  if (!rated.length) return null;
  const total = rated.reduce((t, i) => t.plus(i.weight), new Decimal(0));
  return rated.reduce((t, i) => t.plus(new Decimal(i.rating).times(i.weight)), new Decimal(0)).div(total);
}

export interface Scores { job: string | null; attitude: string | null; initiative: string | null; goals: string | null; overall: string | null }
export const NO_SCORES: Scores = { job: null, attitude: null, initiative: null, goals: null, overall: null };
export const SCORE_KEY: Record<RubricSection, "job" | "attitude" | "initiative"> = { JOB: "job", ATTITUDE: "attitude", INITIATIVE: "initiative" };

/** Weighted averages out of 10, two decimals; `overall` is the aggregate score. A section with nothing rated (no goals, say) gives its share to the others. */
export function appraisalScores(rubric: readonly Criterion[], goals: readonly Goal[], form: Pick<ReviewForm, "marks" | "goalMarks">, weights: AppraisalTemplate["weights"]): Scores {
  const parts: Record<keyof AppraisalTemplate["weights"], Decimal | null> = {
    job: null, attitude: null, initiative: null,
    goals: average(goals.map((g) => ({ weight: g.weight, rating: form.goalMarks[g.id]?.rating ?? null }))),
  };
  for (const s of RUBRIC_SECTIONS) parts[SCORE_KEY[s]] = average(rubric.filter((c) => c.section === s).map((c) => ({ weight: c.weight, rating: form.marks[c.key]?.rating ?? null })));
  let sum = new Decimal(0);
  let share = new Decimal(0);
  for (const k of ["job", "attitude", "initiative", "goals"] as const) {
    const v = parts[k];
    if (!v) continue;
    sum = sum.plus(v.times(weights[k]));
    share = share.plus(weights[k]);
  }
  const text = (d: Decimal | null) => (d ? d.toFixed(2) : null);
  return { job: text(parts.job), attitude: text(parts.attitude), initiative: text(parts.initiative), goals: text(parts.goals), overall: share.gt(0) ? text(sum.div(share)) : null };
}

type Section = keyof AppraisalTemplate["weights"];
const SECTIONS: readonly Section[] = ["job", "attitude", "initiative", "goals"];

/** The sections that count: with lines to score, and not every one of them N/A. The same before scoring starts as at the end. */
export function countedSections(rubric: readonly Criterion[], goals: readonly Goal[], form: Pick<ReviewForm, "marks" | "goalMarks">): Section[] {
  const counts = (ratings: (Score | undefined)[]) => ratings.some((r) => r !== "NA");
  return SECTIONS.filter((k) => k === "goals" ? counts(goals.map((g) => form.goalMarks[g.id]?.rating)) : counts(rubric.filter((c) => SCORE_KEY[c.section] === k).map((c) => form.marks[c.key]?.rating)));
}

/** The share of each section in percent: one that does not count (no goals yet) is 0 and the others make up 100. */
export function countedShares(counted: readonly Section[], weights: AppraisalTemplate["weights"]): Record<Section, string> {
  const total = counted.reduce((t, k) => t + weights[k], 0);
  return Object.fromEntries(SECTIONS.map((k) => [k, counted.includes(k) && total ? `${new Decimal(weights[k]).times(100).div(total).toDecimalPlaces(1)}%` : "0%"])) as Record<Section, string>;
}

/** The band of the aggregate score, rounded to a whole score first: 6.50 → 7 → Exceeds expectations. Null without a score. */
export function ratingFrom(overall: string | null | undefined): Rating | null {
  if (!overall) return null;
  return bandOf(new Decimal(overall).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber());
}

// ── What must be filled in before signing ───────────────────────────────────

const blank = (s: string | undefined | null) => !s?.trim();

export const needsReason = (s: Score): boolean => typeof s === "number" && (s <= 4 || s >= 9);

export function reviewProblems(rubric: readonly Criterion[], goals: readonly Goal[], form: ReviewForm): string[] {
  const out: string[] = [];
  const lines = [...rubric.map((c) => ({ label: c.label, mark: form.marks[c.key] })), ...goals.map((g) => ({ label: g.title, mark: form.goalMarks[g.id] }))];
  const missing = lines.filter((l) => !l.mark?.rating).map((l) => l.label);
  if (missing.length) out.push(`Score every line. Still missing: ${missing.join("; ")}.`);
  else if (!lines.some((l) => typeof l.mark?.rating === "number")) out.push("At least one line needs a score.");
  // A low or a top score needs an example, so the person can understand it.
  const unexplained = lines.filter(({ mark }) => mark && needsReason(mark.rating) && blank(mark.comment));
  if (unexplained.length) out.push(`Give a reason for each score of 4 or below, or 9 and above: ${unexplained.map((u) => u.label).join("; ")}.`);
  for (const f of FEEDBACK_FIELDS) if (blank(form[f.key])) out.push(`Fill in: ${f.label}.`);
  if (!form.nextGoals.length) out.push("Set at least one goal for next year.");
  if (form.nextGoals.some((g) => blank(g.title) || blank(g.measure))) out.push("Give each goal a title and how it is measured.");
  return out;
}

export function feedbackProblems(f: StaffFeedback): string[] {
  if (!f.agreement) return ["Choose whether you agree with this appraisal."];
  return f.agreement === "DISAGREED" && blank(f.comment) ? ["Say in your comments what you do not agree with."] : [];
}

// ── Appraisers ──────────────────────────────────────────────────────────────

/** Employee IDs (Alfred, 26 Dec 2026). An admin can still change one person's appraiser before the scoring is signed. */
export const ALFRED_ID = "E0001";
export const SOIK_CHING_ID = "E0002";
export const APPRAISED_BY_ALFRED = ["E10001", "E10000", "E0005", "E0014", "E0009"]; // Deepa, Danny, Jyoti, Ang See Siang, Marcus
export const appraiserIdFor = (employeeId: string): string => (APPRAISED_BY_ALFRED.includes(employeeId) ? ALFRED_ID : SOIK_CHING_ID);

// ── Who ─────────────────────────────────────────────────────────────────────

export type ViewerRole = "STAFF" | "MANAGER" | "DIRECTOR";
export interface Viewer { employeeId: string | null; isAdmin: boolean }

/** Every hat this viewer wears for this appraisal; none = not their business. */
export function viewerRoles(a: { employeeId: string; reviewerId: string }, v: Viewer): ViewerRole[] {
  const out: ViewerRole[] = [];
  if (v.employeeId && v.employeeId === a.employeeId) out.push("STAFF");
  if (v.employeeId && v.employeeId === a.reviewerId) out.push("MANAGER");
  // Nobody signs off their own appraisal.
  if (v.isAdmin && v.employeeId !== a.employeeId) out.push("DIRECTOR");
  return out;
}

export interface AppraisalContent {
  employeeId: string;
  reviewerId: string;
  status: string;
  review: ReviewForm | null;
  feedback: StaffFeedback | null;
  scores: Scores;
  rating: number | null;
  closingNote: string | null;
  recommendations: string[];
  recommendationNote: string | null;
  proposedIncrement: string | null;
  proposedBonus: string | null;
}

/** The same appraisal without what this viewer may not see. Every page, API answer and PDF goes through here. */
export function appraisalView<T extends AppraisalContent>(a: T, roles: readonly ViewerRole[]): T {
  const [staff, manager, director] = [roles.includes("STAFF"), roles.includes("MANAGER"), roles.includes("DIRECTOR")];
  const scored = a.status !== "MANAGER_REVIEW";
  const staffSigned = a.status === "SIGN_OFF" || a.status === "COMPLETED";
  const seesReview = manager || (scored && (staff || director));
  return {
    ...a,
    review: seesReview && a.review ? { ...a.review, privateNote: manager || director ? a.review.privateNote : "" } : null,
    feedback: staff || (staffSigned && (manager || director)) ? a.feedback : null,
    scores: seesReview ? a.scores : NO_SCORES,
    rating: seesReview ? a.rating : null,
    recommendations: director ? a.recommendations : [],
    recommendationNote: director ? a.recommendationNote : null,
    proposedIncrement: director ? a.proposedIncrement : null,
    proposedBonus: director ? a.proposedBonus : null,
  };
}

/** What each step allows, and who may do it. SIGN_* are done with a signature, on the page or on a phone. */
export const ACTIONS: Record<string, { roles: ViewerRole[]; from: AppraisalStatus[] }> = {
  SAVE_REVIEW: { roles: ["MANAGER"], from: ["MANAGER_REVIEW"] },
  SIGN_MANAGER: { roles: ["MANAGER"], from: ["MANAGER_REVIEW"] },
  SAVE_FEEDBACK: { roles: ["STAFF"], from: ["STAFF_REVIEW"] },
  SIGN_STAFF: { roles: ["STAFF"], from: ["STAFF_REVIEW"] },
  /** Score it again: both signatures are cleared and the staff member reviews it anew. */
  TAKE_BACK: { roles: ["MANAGER", "DIRECTOR"], from: ["STAFF_REVIEW", "SIGN_OFF"] },
  SIGN_OFF: { roles: ["MANAGER"], from: ["SIGN_OFF"] },
  SEND_PDF: { roles: ["MANAGER", "DIRECTOR"], from: ["COMPLETED"] },
  RECOMMEND: { roles: ["DIRECTOR"], from: ["STAFF_REVIEW", "SIGN_OFF", "COMPLETED"] },
  SET_MANAGER: { roles: ["DIRECTOR"], from: ["MANAGER_REVIEW"] },
  SET_RUBRIC: { roles: ["DIRECTOR"], from: ["MANAGER_REVIEW"] },
  REMOVE: { roles: ["DIRECTOR"], from: ["MANAGER_REVIEW", "STAFF_REVIEW", "SIGN_OFF"] },
};
const IN_DRAFT = ["SET_MANAGER", "SET_RUBRIC", "REMOVE"];
const WHEN_CLOSED = ["SEND_PDF", "RECOMMEND"];

/** Why this action is refused; null when it is allowed. */
export function actionProblem(action: string, status: string, cycle: string, roles: readonly ViewerRole[]): string | null {
  const rule = ACTIONS[action];
  if (!rule || !rule.roles.some((r) => roles.includes(r))) return "You cannot do this on this appraisal.";
  if (cycle === "DRAFT" && !IN_DRAFT.includes(action)) return "This appraisal has not started yet.";
  if (cycle === "CLOSED" && !WHEN_CLOSED.includes(action)) return "This year's appraisal is closed.";
  if (!(rule.from as string[]).includes(status)) return `This cannot be done now: the appraisal is at "${statusLabel(status)}".`;
  return null;
}

export const RECOMMENDATIONS = {
  INCREMENT: "Salary increment",
  BONUS: "Bonus",
  PROMOTION: "Promotion",
  TRAINING: "Training",
  IMPROVEMENT_PLAN: "Improvement plan",
  NO_CHANGE: "No change",
} as const;
export type Recommendation = keyof typeof RECOMMENDATIONS;

// ── Signatures ──────────────────────────────────────────────────────────────

export type SignRole = "STAFF" | "MANAGER";
export const SIGN_ROLE_LABEL: Record<SignRole, string> = { STAFF: "Staff member", MANAGER: "Manager" };
export const SIGN_STATEMENT: Record<SignRole, string> = {
  STAFF: "I have read this appraisal and added any feedback I have.",
  MANAGER: "I have scored this appraisal fairly, on the work of the whole period.",
};
/** The phone link opened by the QR code works for this long, and once. */
export const SIGN_LINK_MINUTES = 15;
const MAX_SIGNATURE = 200_000;

/** A small PNG drawn by our own pad, and nothing else (it is shown on pages and put in the PDF). */
export function isSignatureImage(v: unknown): v is string {
  return typeof v === "string" && v.length > 200 && v.length <= MAX_SIGNATURE && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(v);
}

/** The same text for the same content, whatever order the keys are stored in. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

// ── Taking part ─────────────────────────────────────────────────────────────

/** Someone who joined later than this before the period ends is marked, so the directors can leave them out. */
export const MIN_MONTHS_SERVED = 3;

/** Can this person be appraised? Every full-time or contract staff member is, also on probation; `note` tells the directors what to consider. */
export function eligibility(p: ProbationPerson & { partTime?: boolean }, periodEnd: string, today?: string): { can: boolean; note: string | null } {
  if (!probationApplies(p)) return { can: false, note: p.isIntern ? "Interns are not appraised" : "Directors are not appraised" };
  if (p.partTime) return { can: false, note: "Part-time staff are not appraised" };
  const start = p.startDate ? new Date(p.startDate).toISOString().slice(0, 10) : null;
  if (start && start > periodEnd) return { can: false, note: "Joined after the period" };
  const end = new Date(`${periodEnd}T00:00:00Z`);
  const latest = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1 - MIN_MONTHS_SERVED, 1)).toISOString().slice(0, 10);
  if (probationView(p, today).restricted) return { can: true, note: "On probation" };
  if (start && start > latest) return { can: true, note: `Joined less than ${MIN_MONTHS_SERVED} months before the period ended` };
  return { can: true, note: null };
}

/** Second half of the year: this year. First half: last year. */
export function appraisalYear(today: string): number {
  const [y, m] = today.split("-").map(Number);
  return m >= 7 ? y : y - 1;
}

export interface CycleDates { periodStart: string; periodEnd: string; scoreDue: string; staffDue: string; closeDue: string }

/** The dates a new cycle starts with: from the day the forms go out, two weeks to score, one to review and sign, one to sign off. */
export function defaultDates(year: number, today: string): CycleDates {
  const from = today > formsDay(year + 1) ? today : formsDay(year + 1);
  return { periodStart: `${year}-01-01`, periodEnd: `${year}-12-31`, scoreDue: addDays(from, 14), staffDue: addDays(from, 21), closeDue: addDays(from, 28) };
}

export function dateProblems(d: CycleDates): string[] {
  const out: string[] = [];
  if (d.periodStart >= d.periodEnd) out.push("The period must end after it starts.");
  if (!(d.scoreDue <= d.staffDue && d.staffDue <= d.closeDue)) out.push("The due dates must follow the order of the steps.");
  return out;
}

// ── Reminders ───────────────────────────────────────────────────────────────

export const REMIND_DAYS_BEFORE = 3;
export const REMIND_EVERY_DAYS = 7;

/** The last day of the step it is at; null when there is nothing left to do. */
export function stepDue(status: string, d: Pick<CycleDates, "scoreDue" | "staffDue" | "closeDue">): string | null {
  if (status === "MANAGER_REVIEW") return d.scoreDue;
  if (status === "STAFF_REVIEW") return d.staffDue;
  return status === "SIGN_OFF" ? d.closeDue : null;
}

/** From 3 days before the due date, then every 7 days, and never within 3 days of the email that opened the step. */
export function reminderDue(p: { due: string | null; since: string; remindedOn: string | null }, today: string): boolean {
  if (!p.due || today < addDays(p.due, -REMIND_DAYS_BEFORE)) return false;
  if (p.remindedOn && p.remindedOn >= p.since) return today >= addDays(p.remindedOn, REMIND_EVERY_DAYS);
  return today >= addDays(p.since, REMIND_DAYS_BEFORE);
}
