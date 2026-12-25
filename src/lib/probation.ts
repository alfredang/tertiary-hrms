/**
 * Probation and the Career Conversion Programme (Alfred, 16 Dec 2026). Pure functions, no database,
 * so the server, the client components and the unit tests share one rule.
 *
 * Probation
 *  1. Staff only: never interns, never the directors (Alfred Ang, Tan Soik Ching).
 *  2. Default 3 months from the start date (CompanySettings.probationMonths); an admin can change the
 *     default and each person's own start and end date. The end date is the LAST day of probation:
 *     start 7 Oct, 3 months → 7 Oct to 6 Jan.
 *  3. While on probation there is no paid leave and no paid MC: every leave and MC is filed as No
 *     Pay Leave (the leave API does it, for the web and the apps alike).
 *  4. When the period has ended the directors get a Pass / Fail email. Pass ends probation. Fail
 *     terminates the account. Until a director decides, the person is still on probation.
 *
 * CCP: a tick box on staff. The period is one year from the start date unless own dates are set.
 */

export const DEFAULT_PROBATION_MONTHS = 3;
export const CCP_MONTHS = 12;

/** The directors: no probation, and nobody can fail them. */
export const PROBATION_EXEMPT_EMAILS = ["angch@tertiaryinfotech.com", "tansc@tertiaryinfotech.com"] as const;

export type ProbationStatus = "ON_PROBATION" | "PASSED" | "FAILED";

/** What the screens show. REVIEW_DUE = the period has ended and no director has decided yet. */
export type ProbationPhase = "NONE" | "EXEMPT" | "NOT_STARTED" | "ON_PROBATION" | "REVIEW_DUE" | "PASSED" | "FAILED";

type DateLike = Date | string | null | undefined;

/** "YYYY-MM-DD" of a stored date (UTC midnight of the chosen day) or of a date string. */
export function dayKey(d: DateLike): string | null {
  if (!d) return null;
  if (typeof d === "string") return /^\d{4}-\d{2}-\d{2}/.test(d) ? d.slice(0, 10) : null;
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

/** Today in Singapore as "YYYY-MM-DD". */
export function sgtDayKey(now: Date = new Date()): string {
  return new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
}

/**
 * The last day of a period of `months` months starting on `start`: the day before the same day of
 * the month, `months` later (clamped to that month's length). 7 Oct + 3 → 6 Jan; 30 Nov + 3 → 27 Feb.
 */
export function periodEnd(start: string, months: number): string {
  const [y, m, d] = start.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const same = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last)));
  return new Date(same.getTime() - 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function isProbationExempt(email: string | null | undefined): boolean {
  return (PROBATION_EXEMPT_EMAILS as readonly string[]).includes((email ?? "").trim().toLowerCase());
}

export interface ProbationPerson {
  email?: string | null;
  /** Roles exactly ["INTERN"] or employment type INTERN: no probation. */
  isIntern?: boolean;
  startDate?: DateLike;
  probationStart?: DateLike;
  probationEnd?: DateLike;
  probationStatus?: string | null;
}

/** Does probation apply to this person at all (staff, not a director)? */
export function probationApplies(p: ProbationPerson): boolean {
  return !p.isIntern && !isProbationExempt(p.email);
}

/** The default period for a new staff member, or null without a start date. */
export function defaultProbationPeriod(startDate: DateLike, months: number = DEFAULT_PROBATION_MONTHS): { start: string; end: string } | null {
  const start = dayKey(startDate);
  if (!start || months <= 0) return null;
  return { start, end: periodEnd(start, months) };
}

/**
 * The status a staff member starts with: on probation while the period runs, passed once it is
 * over (Alfred, 16 Dec 2026: "set all staff to pass except those still under probation").
 */
export function initialProbation(
  p: ProbationPerson,
  months: number = DEFAULT_PROBATION_MONTHS,
  today: string = sgtDayKey(),
): { start: string | null; end: string | null; status: ProbationStatus | null } {
  if (!probationApplies(p)) return { start: null, end: null, status: null };
  const period = defaultProbationPeriod(p.startDate, months);
  if (!period) return { start: null, end: null, status: "PASSED" };
  return { ...period, status: today > period.end ? "PASSED" : "ON_PROBATION" };
}

export interface ProbationView {
  phase: ProbationPhase;
  /** True while leave and MC are unpaid: on probation, or the period is over with no decision yet. */
  restricted: boolean;
  start: string | null;
  end: string | null;
  /** Days left including today; 0 once the period is over. */
  daysLeft: number;
  /** Short label for a badge: "On probation", "Passed" … */
  label: string;
  /** One sentence for the person page and the apps. */
  detail: string;
}

export function prettyDay(key: string | null): string {
  if (!key) return "—";
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export const PROBATION_UNPAID_RULE =
  "No paid leave and no paid MC during probation: every leave and MC is No Pay Leave.";

export function probationView(p: ProbationPerson, today: string = sgtDayKey()): ProbationView {
  const start = dayKey(p.probationStart);
  const end = dayKey(p.probationEnd);
  const base = { start, end, daysLeft: 0, restricted: false };
  if (p.isIntern) return { ...base, start: null, end: null, phase: "NONE", label: "No probation", detail: "Interns have no probation period." };
  if (isProbationExempt(p.email)) {
    return { ...base, start: null, end: null, phase: "EXEMPT", label: "No probation", detail: "Directors have no probation period." };
  }
  if (p.probationStatus === "PASSED") {
    return { ...base, phase: "PASSED", label: "Probation passed", detail: end ? `Probation ${prettyDay(start)} to ${prettyDay(end)}: passed.` : "Probation passed." };
  }
  if (p.probationStatus === "FAILED") {
    return { ...base, phase: "FAILED", label: "Probation failed", detail: `Probation ${prettyDay(start)} to ${prettyDay(end)}: failed. The account is terminated.` };
  }
  if (p.probationStatus !== "ON_PROBATION" || !start || !end) {
    return { ...base, phase: "NONE", label: "No probation", detail: "No probation period is set." };
  }
  if (today < start) {
    return { ...base, phase: "NOT_STARTED", label: "Probation not started", detail: `Probation runs ${prettyDay(start)} to ${prettyDay(end)}.` };
  }
  if (today > end) {
    return {
      ...base, restricted: true, phase: "REVIEW_DUE", label: "Probation ended: decision due",
      detail: `Probation ended on ${prettyDay(end)}. Waiting for a director to pass or fail it. ${PROBATION_UNPAID_RULE}`,
    };
  }
  const daysLeft = daysBetween(today, end) + 1;
  return {
    ...base, restricted: true, daysLeft, phase: "ON_PROBATION", label: "On probation",
    detail: `On probation ${prettyDay(start)} to ${prettyDay(end)} (${daysLeft} day${daysLeft === 1 ? "" : "s"} left). ${PROBATION_UNPAID_RULE}`,
  };
}

/** Is this person's leave unpaid today because of probation? */
export function isOnProbation(p: ProbationPerson, today: string = sgtDayKey()): boolean {
  return probationView(p, today).restricted;
}

/**
 * Leave types that become No Pay Leave during probation: every one except No Pay Leave itself and
 * Off In Lieu (a day off earned by working a public holiday, not paid leave).
 */
export function probationFilesAsNpl(code: string | null | undefined): boolean {
  return !!code && code !== "NPL" && code !== "AL_OT";
}

export const PROBATION_LEAVE_MESSAGE =
  "You are on probation, so there is no paid leave or paid MC yet. This request is filed as No Pay Leave.";

/**
 * Probation Confirmation workflow (Alfred, 17 Dec 2026): the review email (approve = Confirmed,
 * reject = Terminated) goes to the directors 7 days before the probation ends, then again every 7 days
 * until one of them decides.
 */
export const PROBATION_REVIEW_DAYS_BEFORE = 7;

/** The day the review email first goes out: 7 days before the last day of probation. */
export function probationReviewDate(end: string | null): string | null {
  if (!end) return null;
  return new Date(Date.parse(`${end}T00:00:00Z`) - PROBATION_REVIEW_DAYS_BEFORE * 86_400_000).toISOString().slice(0, 10);
}

/** Is the review email due? From 7 days before the end date, then again every 7 days until decided. */
export function probationReviewDue(
  p: ProbationPerson & { probationReviewSentAt?: Date | null },
  now: Date = new Date(),
): boolean {
  const today = sgtDayKey(now);
  const v = probationView(p, today);
  if (v.phase !== "REVIEW_DUE" && v.phase !== "ON_PROBATION") return false;
  const from = probationReviewDate(v.end);
  if (!from || today < from) return false;
  return !p.probationReviewSentAt || now.getTime() - p.probationReviewSentAt.getTime() >= 7 * 86_400_000;
}

/** The day the next review email goes out; null when no decision is waiting. */
export function nextReviewDay(p: ProbationPerson & { probationReviewSentAt?: Date | null }, now: Date = new Date()): string | null {
  const v = probationView(p, sgtDayKey(now));
  if (v.phase !== "REVIEW_DUE" && v.phase !== "ON_PROBATION") return null;
  const from = probationReviewDate(v.end);
  if (!from || !p.probationReviewSentAt) return from;
  const again = sgtDayKey(new Date(p.probationReviewSentAt.getTime() + 7 * 86_400_000));
  return again > from ? again : from;
}

// ── Career Conversion Programme ─────────────────────────────────────────────

export type CcpPhase = "NONE" | "NOT_STARTED" | "ACTIVE" | "OVER";

export interface CcpView {
  ccp: boolean;
  phase: CcpPhase;
  start: string | null;
  end: string | null;
  label: string;
  detail: string;
}

export function ccpView(
  p: { ccp?: boolean | null; startDate?: DateLike; ccpStart?: DateLike; ccpEnd?: DateLike },
  today: string = sgtDayKey(),
): CcpView {
  if (!p.ccp) return { ccp: false, phase: "NONE", start: null, end: null, label: "Not on CCP", detail: "Not on the Career Conversion Programme." };
  const start = dayKey(p.ccpStart) ?? dayKey(p.startDate);
  const end = dayKey(p.ccpEnd) ?? (start ? periodEnd(start, CCP_MONTHS) : null);
  if (!start || !end) return { ccp: true, phase: "ACTIVE", start, end, label: "CCP", detail: "Career Conversion Programme (no start date on file)." };
  const range = `${prettyDay(start)} to ${prettyDay(end)}`;
  if (today < start) return { ccp: true, phase: "NOT_STARTED", start, end, label: "CCP (not started)", detail: `Career Conversion Programme: ${range}.` };
  if (today > end) return { ccp: true, phase: "OVER", start, end, label: "CCP (over)", detail: `Career Conversion Programme: ${range}. The CCP period is over.` };
  return { ccp: true, phase: "ACTIVE", start, end, label: "CCP", detail: `Career Conversion Programme: ${range}.` };
}

/**
 * Where a staff member stands, for the Staff list's Status column and filter (Alfred, 17 Dec 2026):
 * Confirmed (probation passed, or none to serve: the directors), Probation (not started, running, or
 * ended and waiting for a decision), Left (Resigned / Terminated / Inactive).
 */
export type StaffStanding = "CONFIRMED" | "PROBATION" | "LEFT";

export function staffStanding(status: string, phase: ProbationPhase): StaffStanding {
  if (status !== "ACTIVE" && status !== "ON_LEAVE") return "LEFT";
  if (phase === "NOT_STARTED" || phase === "ON_PROBATION" || phase === "REVIEW_DUE") return "PROBATION";
  return "CONFIRMED";
}

/** "7 Oct 2026 – 6 Jan 2027" for the Staff list; "—" when no probation is on file. */
export function probationPeriodLabel(start: DateLike, end: DateLike): string {
  const a = dayKey(start);
  const b = dayKey(end);
  return a && b ? `${prettyDay(a)} – ${prettyDay(b)}` : "—";
}

/**
 * The Status shown and chosen on a person's page (Alfred, 17 Dec 2026): Confirmed, Probation,
 * Terminated or Resigned. Confirmed and Probation are active accounts (status ACTIVE; which one comes
 * from the probation record); Terminated and Resigned are inactive and cannot sign in. Interns have no
 * probation, so theirs reads Active. Inactive is an older status kept for the rows that still hold it.
 */
export type StatusChoice = "CONFIRMED" | "PROBATION" | "ACTIVE" | "TERMINATED" | "RESIGNED" | "INACTIVE";

export const STATUS_CHOICE_LABEL: Record<StatusChoice, string> = {
  CONFIRMED: "Confirmed",
  PROBATION: "Probation",
  ACTIVE: "Active",
  TERMINATED: "Terminated",
  RESIGNED: "Resigned",
  INACTIVE: "Inactive",
};

export function statusChoice(status: string, p: ProbationPerson, today: string = sgtDayKey()): StatusChoice {
  if (status === "TERMINATED" || status === "RESIGNED" || status === "INACTIVE") return status;
  if (p.isIntern) return "ACTIVE";
  return staffStanding(status, probationView(p, today).phase) === "PROBATION" ? "PROBATION" : "CONFIRMED";
}

/** The choices offered when editing: Probation only where probation applies (staff, not the directors). */
export function statusChoices(current: StatusChoice, p: ProbationPerson): StatusChoice[] {
  const working: StatusChoice[] = p.isIntern ? ["ACTIVE"] : probationApplies(p) ? ["CONFIRMED", "PROBATION"] : ["CONFIRMED"];
  const out: StatusChoice[] = [...working, "TERMINATED", "RESIGNED"];
  if (!out.includes(current)) out.push(current);
  return out;
}

/** The Employee.status a choice is saved as. */
export function statusForChoice(choice: StatusChoice): "ACTIVE" | "TERMINATED" | "RESIGNED" | "INACTIVE" {
  return choice === "CONFIRMED" || choice === "PROBATION" ? "ACTIVE" : choice;
}
