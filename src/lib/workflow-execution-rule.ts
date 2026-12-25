/**
 * Execution history of the Agentic Workflows (Alfred, 25 Dec 2026: "follow the ai-lms-tms method to show
 * the workflows and execution history"). Pure, no database; the loader is src/lib/workflow-executions.ts.
 *
 * An execution is either a RUN (one 08:30 roll-up, or one "Send" click) or an ITEM (one person's probation,
 * one payslip). One rule for its status: any failed step makes it Failed and names the step; otherwise a step
 * still open makes it Processing; otherwise it is Completed. A time no record holds is null and shown as
 * "Not recorded", never guessed.
 */
import { MONTH_NAMES } from "./month-names";
import { prettyDay, probationReviewDate, sgtDayKey } from "./probation";

export * from "./workflow-list";

/** The 08:30 SGT roll-up runs several workflows; a payslip "Send" click is logged under its own job id. */
export const ROLLUP_JOB = "missed-clock-out-rollup";
export const PAYSLIP_SEND_JOB = "monthly-payslip-send";
/** First pay month the Monthly Payslip workflow sends by itself (built 17 Dec 2026). */
export const PAYSLIP_FIRST_MONTH = "2026-12";

export type ExecutionStatus = "completed" | "processing" | "failed";
/** waiting = not reached yet; skipped = not needed for this one. */
export type StepStatus = ExecutionStatus | "waiting" | "skipped";

export interface ExecutionStep {
  name: string;
  status: StepStatus;
  detail?: string;
  /** ISO time, or YYYY-MM-DD when only the day is on record. */
  at?: string | null;
}

export interface WorkflowExecution {
  id: string;
  title: string;
  subtitle?: string;
  trigger: string;
  kind: "run" | "item";
  status: ExecutionStatus;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  steps: ExecutionStep[];
  /** The person's page, or the request itself, for an item. */
  href?: string;
  hrefLabel?: string;
}

export const EXECUTION_STATUS_LABELS: Record<ExecutionStatus, string> = {
  completed: "Completed",
  processing: "Processing",
  failed: "Failed",
};

/** A step before its place in the flow is known. */
export interface StepFact {
  name: string;
  /** Truthy = done; a date is also its time. */
  done?: Date | string | boolean | null;
  failed?: string | null | false;
  skipped?: string | null | false;
  detail?: string | null | false;
}

const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
/** Milliseconds of an ISO time, or of a day at midnight in Singapore. */
const ms = (s: string) => Date.parse(isDay(s) ? `${s}T00:00:00+08:00` : s);
const stamp = (v: Date | string | null | undefined): string | null => (v ? (v instanceof Date ? v.toISOString() : v) : null);

/** The first open step is the one in progress; later open steps are not reached. After a failure none is in progress. */
export function settleSteps(facts: StepFact[]): ExecutionStep[] {
  let blocked = false;
  return facts.map((f) => {
    // A step that was done keeps its own note, not the reason it might have been left out.
    const detail = f.failed || (!f.done && f.skipped) || f.detail || undefined;
    const base = { name: f.name, ...(detail ? { detail } : {}) };
    if (f.failed) {
      blocked = true;
      return { ...base, status: "failed" as const };
    }
    if (f.done) return { ...base, status: "completed" as const, at: f.done === true ? null : stamp(f.done) };
    if (f.skipped) return { ...base, status: "skipped" as const };
    const status = blocked ? ("waiting" as const) : ("processing" as const);
    blocked = true;
    return { ...base, status };
  });
}

export function executionStatus(steps: ExecutionStep[]): ExecutionStatus {
  if (steps.some((s) => s.status === "failed")) return "failed";
  return steps.some((s) => s.status === "processing" || s.status === "waiting") ? "processing" : "completed";
}

export function buildExecution(input: {
  id: string;
  title: string;
  subtitle?: string;
  trigger: string;
  kind: "run" | "item";
  startedAt: Date | string | null;
  finishedAt?: Date | string | null;
  steps: ExecutionStep[];
  href?: string;
  hrefLabel?: string;
  now?: Date;
}): WorkflowExecution {
  const status = executionStatus(input.steps);
  const startedAt = stamp(input.startedAt);
  let finishedAt = status === "processing" ? null : stamp(input.finishedAt);
  if (startedAt && finishedAt && ms(finishedAt) < ms(startedAt)) finishedAt = null;
  const end = status === "processing" ? (input.now ?? new Date()).getTime() : finishedAt ? ms(finishedAt) : null;
  return {
    id: input.id,
    title: input.title,
    ...(input.subtitle ? { subtitle: input.subtitle } : {}),
    trigger: input.trigger,
    kind: input.kind,
    status,
    startedAt,
    finishedAt,
    durationMs: startedAt && end !== null ? Math.max(0, end - ms(startedAt)) : null,
    steps: input.steps,
    ...(input.href ? { href: input.href } : {}),
    ...(input.hrefLabel ? { hrefLabel: input.hrefLabel } : {}),
  };
}

/** "850 ms", "42 s", "3 min 7 s", "5 h 12 min", "2 days 4 h". */
export function formatDuration(value: number | null): string {
  if (value === null) return "";
  if (value < 1000) return `${Math.round(value)} ms`;
  const s = Math.floor(value / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} day${d === 1 ? "" : "s"}${h % 24 ? ` ${h % 24} h` : ""}`;
}

/** A step or execution time in Singapore time; the day alone when only the day is on record. */
export function formatWhen(at: string | null | undefined): string {
  if (!at) return "";
  if (isDay(at)) return prettyDay(at);
  return new Date(at).toLocaleString("en-GB", {
    timeZone: "Asia/Singapore", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

/** Newest first; an undated one last. */
export function sortExecutions(list: WorkflowExecution[]): WorkflowExecution[] {
  const key = (e: WorkflowExecution) => (e.startedAt ? ms(e.startedAt) : 0);
  return [...list].sort((a, b) => key(b) - key(a));
}

// ── Runs (CronJobRun) ───────────────────────────────────────────────────────

export interface RunRow {
  id: string;
  jobId: string;
  status: string;
  trigger: string;
  startedAt: Date;
  finishedAt: Date | null;
  details: unknown;
  error: string | null;
  summary?: string | null;
}

const RUN_LIMIT_MS = 30 * 60_000;
export const runDetails = (r: RunRow) => (r.details && typeof r.details === "object" ? r.details : {}) as Record<string, unknown>;
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export const runTrigger = (r: RunRow, when = "08:30") => (r.trigger === "MANUAL" ? "Run Now" : `Schedule (${when})`);
/** Still marked as running long after it should have ended. */
export const runHung = (r: RunRow, now: Date) => r.status === "RUNNING" && now.getTime() - r.startedAt.getTime() > RUN_LIMIT_MS;

/** The run itself: done, still going, or stopped before it reached the workflow. */
export function startFact(r: RunRow, now: Date, name = "Start the 08:30 run"): StepFact {
  if (r.status === "FAILED") return { name, failed: r.error || "The run failed before it reached this workflow." };
  if (r.status === "RUNNING") {
    return runHung(r, now) ? { name, failed: "The run did not finish." } : { name };
  }
  return { name, done: r.startedAt };
}

/**
 * The 08:30 run, listed only when it could not send a review email (Alfred, 26 Dec 2026: "we don't need the
 * daily probation check"). The people on probation are the list; a run with nothing wrong is null.
 */
export function probationRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  const reached = typeof d.probationDue === "number";
  if (!reached && r.status !== "FAILED" && r.status !== "RUNNING") return null;
  const due = Number(d.probationDue ?? 0);
  const sent = Number(d.probationEmailed ?? 0);
  const failedNames = strings(d.probationFailed);
  const missed = Math.max(due - sent, failedNames.length);
  const readError = typeof d.probationError === "string" ? d.probationError : null;
  if (reached && !readError && missed === 0 && r.status === "SUCCESS") return null;
  if (r.status === "RUNNING" && !runHung(r, now)) return null;
  const steps = settleSteps([
    startFact(r, now),
    { name: "Find the reviews due", done: reached && !readError, failed: readError, detail: due ? `${due} review${due === 1 ? "" : "s"} due` : "No review due" },
    {
      name: "Email the directors",
      failed: missed > 0 && `${missed} of ${due} not sent${failedNames.length ? `: ${failedNames.join(", ")}` : ""}. The next 08:30 run tries again.`,
      done: sent > 0,
      skipped: reached && !readError && "Nobody due that day",
      detail: `${sent} sent`,
    },
  ]);
  return buildExecution({ id: `run:${r.id}`, title: "Review email not sent", trigger: runTrigger(r), kind: "run", startedAt: r.startedAt, finishedAt: r.finishedAt, steps, now });
}

/** Day of the month in Singapore. */
export const sgtDate = (d: Date) => Number(sgtDayKey(d).slice(8));

/** A roll-up line, or null when the roll-up had nothing to do for it that day ("skipped (…)"). */
export const activeLine = (v: unknown): string | null => (typeof v === "string" && !v.startsWith("skipped") ? v : null);

/** Payslips held back because payroll did not tally them with CPF. No step for a run from before the check, or with nothing due. */
function heldFact(v: unknown): StepFact[] {
  if (!Array.isArray(v)) return [];
  const held = strings(v);
  return [{ name: "Tallied with the CPF statement?", failed: held.length > 0 && `${held.length} held, not emailed: ${held.join("; ")}`, done: true, detail: "Every payslip due tallies" }];
}

/** One payslip mailing run. Null on the days there is nothing to send. Making the payslips: payrollRun(). */
export function payslipRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  if (r.jobId === PAYSLIP_SEND_JOB) {
    const failed = strings(d.failed);
    const sent = Number(d.sent ?? 0);
    const fact = startFact(r, now);
    const steps = settleSteps([
      { ...fact, name: "Send clicked" },
      ...heldFact(d.held),
      {
        name: "Email the payslips",
        failed: failed.length > 0 && `${sent} sent, ${failed.length} failed: ${failed.join(", ")}`,
        done: sent > 0 && r.finishedAt,
        skipped: r.status === "SUCCESS" && (strings(d.held).length ? "Nothing else to send" : "Nothing left to send"),
        detail: `${sent} sent`,
      },
    ]);
    return buildExecution({
      id: `run:${r.id}`, title: `Send by hand${typeof d.month === "string" ? `: ${d.month}` : ""}`,
      trigger: typeof d.by === "string" && d.by ? d.by : "Admin", kind: "run", startedAt: r.startedAt, finishedAt: r.finishedAt, steps, now,
    });
  }

  const emails = activeLine(d.payslipEmails);
  const day = sgtDate(r.startedAt);
  const stopped = (r.status === "FAILED" || r.status === "RUNNING") && day >= 3 && day <= 7;
  if (!emails && !stopped) return null;
  const emailFailed = !!emails && (/^failed/.test(emails) || /, \d+ failed$/.test(emails));
  const failedNames = strings(d.payslipEmailFailed);
  const steps = settleSteps([
    startFact(r, now),
    ...heldFact(d.payslipEmailHeld),
    { name: "Email the payslips", failed: emailFailed && `${emails}${failedNames.length ? `: ${failedNames.join(", ")}` : ""}`, done: !!emails, detail: emails },
  ]);
  return buildExecution({ id: `run:${r.id}`, title: "Payslip emails", trigger: runTrigger(r), kind: "run", startedAt: r.startedAt, finishedAt: r.finishedAt, steps, now });
}

// ── Items ───────────────────────────────────────────────────────────────────

export interface ProbationItem {
  id: string;
  name: string;
  /** YYYY-MM-DD */
  start: string | null;
  end: string | null;
  probationStatus: string | null;
  reviewSentAt: Date | null;
  decidedAt: Date | null;
  decidedBy: string | null;
  /** From the audit log: was the staff member emailed the outcome? Null = no record. */
  outcome: { sent: boolean; at: Date } | null;
}

/** One person's probation, from its first day to the outcome email. */
export function probationItem(p: ProbationItem, now: Date = new Date()): WorkflowExecution {
  const today = sgtDayKey(now);
  const reviewOn = probationReviewDate(p.end);
  const decided = p.probationStatus === "PASSED" || p.probationStatus === "FAILED";
  const passed = p.probationStatus === "PASSED";
  const reached = !!reviewOn && today >= reviewOn;
  const overdue = !decided && !p.reviewSentAt && !!reviewOn && today > reviewOn;
  const steps = settleSteps([
    { name: "Probation starts", done: p.start ?? true, detail: "Leave and MC are unpaid until confirmed" },
    {
      name: "7 days before the end",
      done: reached && reviewOn,
      skipped: decided && "Decided earlier",
      detail: reviewOn ? `Ends ${prettyDay(p.end)}; the review starts ${prettyDay(reviewOn)}` : "No end date on file",
    },
    {
      name: "Review email to the directors",
      done: p.reviewSentAt,
      failed: overdue && `Due ${prettyDay(reviewOn)}, not sent yet. The next 08:30 run sends it.`,
      skipped: decided && "Decided without it",
      detail: p.reviewSentAt && !decided ? "Sent again every 7 days until decided" : reached ? "Goes out at the next 08:30 run" : null,
    },
    {
      name: "A director decides",
      done: decided && (p.decidedAt ?? true),
      detail: decided ? `${passed ? "Approved" : "Rejected"}${p.decidedBy ? ` by ${p.decidedBy}` : ""}` : "Approve or Reject, by email or on the person's page",
    },
    { name: "Status changed", done: decided && (p.decidedAt ?? true), detail: decided ? (passed ? "Confirmed" : "Terminated") : null },
    {
      name: "Email to the staff member",
      done: p.outcome?.sent && p.outcome.at,
      failed: p.outcome && !p.outcome.sent && "The outcome email could not be sent. Tell the staff member directly.",
      skipped: decided && "No record of this email",
      detail: p.outcome?.sent ? "Cc the directors" : null,
    },
  ]);
  return buildExecution({
    id: `probation:${p.id}`, title: p.name,
    subtitle: `Probation ${prettyDay(p.start)} to ${prettyDay(p.end)}${decided ? ` · ${passed ? "Approved: Confirmed" : "Rejected: Terminated"}` : ""}`,
    trigger: "Employment start date", kind: "item", startedAt: p.start, finishedAt: p.outcome?.at ?? p.decidedAt, steps, href: `/employees/${p.id}`, now,
  });
}

/** Placeholder addresses (".noemail@") are never emailed. */
export const canBeEmailed = (email: string | null | undefined): boolean => !!email && !email.includes(".noemail@");

export interface PayslipItem {
  id: string;
  employeeDbId: string;
  name: string;
  intern: boolean;
  /** Pay month, YYYY-MM. */
  month: string;
  source: string | null;
  createdAt: Date;
  emailedAt: Date | null;
  active: boolean;
  hasEmail: boolean;
}

/** One person's payslip for one month. Null for a month from before the workflow that was never emailed. */
export function payslipItem(p: PayslipItem, now: Date = new Date()): WorkflowExecution | null {
  if (!p.emailedAt && p.month < PAYSLIP_FIRST_MONTH) return null;
  const [year, month] = p.month.split("-").map(Number);
  const next = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, "0")}`;
  const opens = `${next}-03`;
  const closes = `${next}-07`;
  const today = sgtDayKey(now);
  const notSent = !p.active ? "Left the company: not emailed" : !p.hasEmail ? "No email address on file" : null;
  const steps = settleSteps([
    {
      name: "Payslip made", done: p.createdAt,
      detail: p.source === "CPF" ? "From the CPF statement" : p.source === "BASE_SALARY" ? (p.intern ? "From the monthly allowance" : "From base salary") : null,
    },
    { name: "Sending opens", done: today >= opens && opens, skipped: p.emailedAt ? "Sent by hand before the 3rd" : notSent, detail: `08:30 on ${prettyDay(opens)} to ${prettyDay(closes)}` },
    {
      name: "Email to the person",
      done: p.emailedAt,
      skipped: notSent,
      failed: !p.emailedAt && !notSent && today > closes && `Not sent by ${prettyDay(closes)}. If it is held, upload the CPF statement first; then send it from the Payslips table below.`,
      detail: p.emailedAt ? "Payslip PDF and month summary, Bcc the directors" : p.intern ? "The 08:30 run tries each morning" : "The 08:30 run sends it once payroll tallies with the CPF statement",
    },
  ]);
  return buildExecution({
    id: `payslip:${p.id}`, title: p.name, subtitle: `${MONTH_NAMES[month - 1]} ${year} payslip · ${p.intern ? "Intern" : "Staff"}`,
    trigger: "Payslip made", kind: "item", startedAt: p.createdAt, finishedAt: p.emailedAt, steps, href: `/employees/${p.employeeDbId}`, now,
  });
}

// ── Status chip ─────────────────────────────────────────────────────────────

export interface FlowStatus {
  state: "active" | "stopped";
  detail: string;
  lastRunAt: string | null;
}

/** The run is daily, so a day and two hours without one means the schedule is not calling the HRMS. */
export const RUN_LATE_MS = 26 * 3600_000;

/** What calls a workflow (timetable: src/lib/workflow-schedules.ts), and how long without a run means it has stopped. */
export interface RunSchedule {
  run: string;
  lateMs: number;
}
export const ROLLUP_SCHEDULE: RunSchedule = { run: "08:30 run", lateMs: RUN_LATE_MS };
/** A week and two hours. */
export const WEEKLY_LATE_MS = 170 * 3600_000;

export function flowStatus(last: Pick<RunRow, "status" | "startedAt" | "error" | "summary"> | null, now: Date = new Date(), { run, lateMs }: RunSchedule = ROLLUP_SCHEDULE): FlowStatus {
  if (!last) return { state: "stopped", detail: `The ${run} has never been recorded, so nothing goes out by itself.`, lastRunAt: null };
  const lastRunAt = last.startedAt.toISOString();
  if (now.getTime() - last.startedAt.getTime() > lateMs) {
    return { state: "stopped", detail: `The ${run} has not started since ${prettyDay(sgtDayKey(last.startedAt))}. Nothing goes out by itself until the schedule calls it again.`, lastRunAt };
  }
  if (last.status === "FAILED") return { state: "stopped", detail: `The last ${run} failed: ${last.error || last.summary || "no reason recorded"}.`, lastRunAt };
  return { state: "active", detail: last.status === "RUNNING" ? "Running now." : "Running. The last run finished.", lastRunAt };
}
