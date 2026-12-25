/**
 * Executions of the Payroll, Finance and Alerts workflows (Alfred, 25 Dec 2026). Pure, no database; the loader
 * is src/lib/workflow-executions.ts. Each one reads what the job itself wrote in its run log (CronJobRun) or
 * the records it left. What was not recorded says so; no pay or bank amounts are shown.
 */
import { MONTH_NAMES } from "./month-names";
import { prettyDay } from "./probation";
import {
  activeLine, buildExecution, ROLLUP_JOB, runDetails, runHung, runTrigger, settleSteps, sgtDate, startFact, strings,
  type RunRow, type StepFact, type WorkflowExecution,
} from "./workflow-execution-rule";

export const PAYROLL_CRON_JOB = "monthly-payroll";
/** "Auto-Generate" on Payroll → Process Payroll. */
export const PAYROLL_GENERATE_JOB = "payroll-generate";
export const CPF_UPLOAD_JOB = "cpf-submission-upload";
export const BANK_IMPORT_JOB = "bank-statement-import";
export const RECONCILIATION_JOB = "weekly-bank-reconciliation";
export const QUICKBOOKS_JOB = "quickbooks-health";
export const CLOCK_REMINDER_JOB = "missed-clock-out-reminder";
export const COMPLIANCE_JOB = "hr-compliance";
export const OFF_DAY_HOURS_JOB = "timesheet-reminder";
export const INTERN_END_JOB = "deactivate-expired-interns";

const NOT_LOGGED = "Not recorded before 25 Dec 2026";
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const text = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const monthLabel = (year: number, month: number) => `${MONTH_NAMES[month - 1]} ${year}`;
const runOf = (r: RunRow, now: Date, title: string, trigger: string, facts: StepFact[], extra: { subtitle?: string; href?: string; hrefLabel?: string } = {}) =>
  buildExecution({ id: `run:${r.id}`, title, trigger, kind: "run", startedAt: r.startedAt, finishedAt: r.finishedAt, steps: settleSteps(facts), now, ...extra });
const clickedBy = (d: Record<string, unknown>) => text(d.by) ?? "Admin";

// ── Onboarding and leave ────────────────────────────────────────────────────

/** Daily: closes the account of an intern whose last day has passed. */
export function internEndRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const d = runDetails(r);
  const off = d.skipped === "feature disabled";
  const reached = typeof d.deactivated === "number";
  const people = Array.isArray(d.interns) ? d.interns.map((i) => text(obj(i).name)).filter((n): n is string => !!n) : [];
  return runOf(r, now, "Daily internship check", runTrigger(r, "00:30"), [
    startFact(r, now, "Start the 00:30 run"),
    { name: "Look for internships that ended", done: reached && !off, skipped: off && "Turned off in Settings → Cron Jobs", detail: people.length ? people.join(", ") : "None ended" },
    { name: "Close the account", done: people.length > 0, skipped: reached && (off ? "Turned off" : "Nobody to close"), detail: "Status Inactive: they can no longer sign in" },
  ], reached && !off ? { subtitle: people.length ? `${count(people.length, "account")} closed` : "None ended" } : {});
}

/** January: last year's unused annual leave carried into the new year. Null in any other month. */
export function leaveResetRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  const line = activeLine(d.alRollover);
  const january = new Date(r.startedAt.getTime() + 8 * 3600_000).getUTCMonth() === 0;
  if (!line && !(january && r.status !== "SUCCESS")) return null;
  return runOf(r, now, line ? `Annual leave ${line}` : "Annual leave reset", runTrigger(r), [
    startFact(r, now),
    { name: "Start the new year's balances", done: !!line, detail: count(num(d.alRolledEmployees), "person", "people") },
    { name: "Carry unused days forward", done: !!line, detail: `${count(num(d.alCarriedDays), "day")} carried in total, for one year only` },
  ], { href: "/leave/annual", hrefLabel: "Open Annual Leave" });
}

// ── Payroll ─────────────────────────────────────────────────────────────────

/** Making the month's payslips: in the 08:30 roll-up on the 1st to 3rd, or by hand. Null on other days. */
export function payrollRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  const rollup = r.jobId === ROLLUP_JOB;
  const line = rollup ? activeLine(d.payroll) : text(d.summary);
  const stopped = rollup && (r.status === "FAILED" || r.status === "RUNNING") && sgtDate(r.startedAt) <= 3;
  if (rollup && !line && !stopped) return null;
  const broken = !!line?.startsWith("failed");
  const errors = num(rollup ? d.payrollErrors : d.errors);
  const attention = rollup ? strings(d.payrollAttention) : [...strings(d.staffNotOnCpf).map((n) => `${n}: not on the CPF statement`), ...strings(d.problems)];
  const cpf = rollup ? d.payrollCpfUploaded : d.cpfUploaded;
  const told = d.payrollDirectorsTold;
  const generate = r.jobId === PAYROLL_GENERATE_JOB;
  const detail = `${line ?? ""}${attention.length ? `. Needs attention: ${attention.join("; ")}` : ""}`;
  return runOf(r, now, line && !broken ? `Payroll: ${line.split(":")[0]}` : "Month-end payroll", generate ? clickedBy(d) : runTrigger(r), [
    startFact(r, now, rollup ? undefined : generate ? "Auto-Generate clicked" : "Start the payroll run"),
    {
      name: "Look for the CPF statement", done: !!line,
      detail: broken ? null : cpf === true ? "Uploaded: staff payslips come from it, interns from their allowance" : cpf === false ? "Not uploaded: staff are paid from base salary" : null,
    },
    { name: "Make the payslips", failed: (broken || errors > 0) && detail, done: !!line, detail },
    {
      name: "Tell the directors",
      done: told === "sent",
      failed: told === "failed" && "The payroll summary email could not be sent.",
      skipped: !rollup ? "Started by hand: the result is on the screen" : told === "nothing" ? "Nothing changed since the last run" : broken ? "The payroll did not finish" : line && "No record of this email",
      detail: told === "sent" ? "To tansc@, Cc angch@" : null,
    },
  ], { href: "/payroll", hrefLabel: "Open Payroll" });
}

/** A two-call upload: everything before the stage it reached is done, and a failure sits on that stage. */
function uploadStage<S extends string>(r: RunRow, stages: readonly S[], now: Date) {
  const d = runDetails(r);
  const at = r.status === "SUCCESS" ? stages.length : Math.max(0, stages.indexOf(d.stage as S));
  const failed = r.status === "FAILED" ? r.error || "It failed; no reason was recorded." : runHung(r, now) ? "It did not finish." : null;
  return (s: S) => ({ done: stages.indexOf(s) < at, failed: stages.indexOf(s) === at && failed });
}

export function cpfUploadRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const d = runDetails(r);
  const stage = uploadStage(r, ["read", "file", "match", "write"] as const, now);
  const [month, year, total, matched, errors] = [num(d.month), num(d.year), num(d.total), num(d.matched), num(d.errors)];
  const unmatched = strings(d.unmatched);
  const match = stage("match");
  const write = stage("write");
  return runOf(r, now, month && year ? monthLabel(year, month) : "CPF statement", clickedBy(d), [
    { name: "Statement uploaded", done: r.startedAt, detail: text(d.file) },
    { name: "Read the statement", ...stage("read"), detail: total ? `${count(total, "person", "people")} on the statement` : null },
    { name: "File it in the CPF Drive folder", ...stage("file"), detail: "One file per month" },
    {
      name: "Match the people", done: match.done,
      failed: match.failed || (unmatched.length > 0 && `${matched} of ${total} matched. No payslip made for: ${unmatched.join(", ")}`),
      detail: total ? `${matched} of ${total} matched` : null,
    },
    {
      name: "Make the payslips", done: write.done,
      failed: write.failed || (errors > 0 && `${count(errors, "payslip")} not made: ${strings(d.problems).join("; ")}`),
      detail: write.done ? `${num(d.created)} made, ${num(d.updated)} updated` : null,
    },
  ], { href: "/payroll/cpf-submissions", hrefLabel: "Open CPF Submission" });
}

export interface CpfMonth {
  /** YYYY-MM */
  month: string;
  payslips: number;
  filed: boolean;
  madeAt: Date;
}

/** A month whose upload was not logged: read back from the payslips it made. */
export function cpfMonthItem(m: CpfMonth): WorkflowExecution {
  const [year, month] = m.month.split("-").map(Number);
  return buildExecution({
    id: `cpf:${m.month}`, title: monthLabel(year, month), subtitle: `${count(m.payslips, "payslip")} from the CPF statement`, trigger: "Statement uploaded",
    kind: "item", startedAt: m.madeAt, finishedAt: null, href: "/payroll/cpf-submissions", hrefLabel: "Open CPF Submission",
    steps: settleSteps([
      { name: "Statement uploaded", done: true },
      { name: "File it in the CPF Drive folder", done: m.filed, skipped: "No link to the statement on record" },
      { name: "Match the people", skipped: NOT_LOGGED },
      { name: "Make the payslips", done: m.madeAt, detail: count(m.payslips, "payslip") },
    ]),
  });
}

// ── Finance ─────────────────────────────────────────────────────────────────

const STATEMENTS = { href: "/accounting/bank-statements", hrefLabel: "Open Bank Statements" };

export function bankImportRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const d = runDetails(r);
  const stage = uploadStage(r, ["read", "save"] as const, now);
  const save = stage("save");
  const [saved, already] = [num(d.saved), num(d.skipped)];
  return runOf(r, now, text(d.file) ?? "Bank statement", clickedBy(d), [
    { name: "Statement uploaded", done: r.startedAt },
    { name: "Read the transactions", ...stage("read"), detail: num(d.count) ? count(num(d.count), "transaction") : null },
    {
      name: "Copy the file to Drive", done: d.drive === true,
      failed: d.drive === false && `Not copied: ${text(d.driveError) ?? "no reason recorded"}. The transactions are not affected.`,
      skipped: !!stage("read").failed && "The file could not be read", detail: "40 Bank Statements",
    },
    { name: "Leave out duplicates", done: save.done, skipped: !!save.failed && "Not reached", detail: save.done ? `${already} already in the HRMS` : null },
    {
      name: "Save the new transactions", done: save.done && saved > 0,
      failed: save.failed || (save.done && d.verified === false && "Not every new transaction was saved. Upload the statement again: duplicates are left out."),
      skipped: save.done && "Nothing new to save", detail: save.done ? `${saved} saved` : null,
    },
  ], STATEMENTS);
}

export interface ImportBatch {
  id: string;
  saved: number;
  /** YYYY-MM-DD */
  from: string | null;
  to: string | null;
  createdAt: Date;
  by: string | null;
}

/** A statement imported before imports were logged: read back from the transactions it saved. */
export function importBatchItem(b: ImportBatch): WorkflowExecution {
  return buildExecution({
    id: `import:${b.id}`, title: `Statement ${prettyDay(b.from)} to ${prettyDay(b.to)}`, subtitle: `${count(b.saved, "transaction")} saved`,
    trigger: b.by ?? "Not recorded", kind: "item", startedAt: b.createdAt, finishedAt: b.createdAt, ...STATEMENTS,
    steps: settleSteps([
      { name: "Statement uploaded", done: b.createdAt },
      { name: "Read the transactions", done: b.createdAt },
      { name: "Copy the file to Drive", skipped: NOT_LOGGED },
      { name: "Leave out duplicates", skipped: NOT_LOGGED },
      { name: "Save the new transactions", done: b.createdAt, detail: `${b.saved} saved` },
    ]),
  });
}

export interface ReconciliationRow {
  id: string;
  /** YYYY-MM-DD */
  from: string | null;
  to: string | null;
  status: string;
  trigger: string;
  createdAt: Date;
  updatedAt: Date;
  bankCount: number;
  qbCount: number;
  matched: number;
  /** Lines that do not match and nobody has reviewed yet. */
  toReview: number;
  error: string | null;
  by: string | null;
  /** The scheduled run that made it, when there was one. */
  run: RunRow | null;
}

export function reconciliationItem(b: ReconciliationRow, now: Date = new Date()): WorkflowExecution {
  const completed = b.status === "COMPLETED";
  const hung = b.status === "RUNNING" && now.getTime() - b.createdAt.getTime() > 30 * 60_000;
  const failed = b.status === "FAILED" ? b.error || "No reason recorded." : hung && "It did not finish.";
  const emailed = b.run ? runDetails(b.run).emailed : undefined;
  const period = `${prettyDay(b.from)} to ${prettyDay(b.to)}`;
  return buildExecution({
    id: `recon:${b.id}`, title: period, subtitle: completed ? `${b.matched} of ${count(b.bankCount, "bank line")} matched · ${b.toReview} still to review` : undefined,
    trigger: b.run ? runTrigger(b.run, "Monday 08:00") : b.by ?? (b.trigger === "SCHEDULED" ? "Schedule (Monday 08:00)" : "Bank Reconciliation page"),
    kind: "run", startedAt: b.createdAt, finishedAt: b.run?.finishedAt ?? (b.status === "FAILED" ? b.updatedAt : null),
    href: `/accounting/reconciliation?run=${b.id}`, hrefLabel: "Open the reconciliation", now,
    steps: settleSteps([
      { name: "Choose the period", done: b.createdAt, detail: period },
      { name: "Compare the bank with QuickBooks", done: completed, failed, detail: completed ? `${count(b.bankCount, "bank line")}, ${count(b.qbCount, "QuickBooks line")}` : null },
      { name: "List the differences", done: completed, detail: completed ? `${b.matched} matched, ${b.toReview} still to review` : null },
      {
        name: "Email the directors", done: emailed === true && (b.run?.finishedAt ?? true),
        failed: emailed === false && completed && "The summary email could not be sent. Open the reconciliation instead.",
        skipped: completed && (b.trigger === "SCHEDULED" ? "No record of this email" : "Started by hand: the result is on the page"),
        detail: emailed === true ? "To tansc@, Cc angch@; the accountants get a notice" : null,
      },
    ]),
  });
}

/** A scheduled reconciliation that stopped before it could store anything. */
export function reconciliationFailedRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const reason = r.error || r.summary;
  return runOf(r, now, "Weekly bank reconciliation", runTrigger(r, "Monday 08:00"), [
    { ...startFact({ ...r, error: reason ?? null }, now, "Start the weekly run") },
    { name: "Compare the bank with QuickBooks" },
    { name: "Email the directors" },
  ]);
}

export function quickbooksRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const d = runDetails(r);
  const health = obj(d.health);
  const clear = obj(d.toClear);
  const state = text(health.status);
  const message = text(health.message);
  const ok = state === "OK";
  const told = num(clear.notified);
  const facts: StepFact[] = [
    // The run itself worked when it has a result, also when the result is that QuickBooks is down.
    state ? { name: "Start the 07:00 check", done: r.startedAt } : startFact(r, now, "Start the 07:00 check"),
    {
      name: "Check the QuickBooks connection", done: !!state, failed: state === "FAIL" && (message ?? "QuickBooks did not answer."),
      detail: ok ? `Connected${text(health.companyName) ? ` to ${health.companyName}` : ""}` : message,
    },
    { name: "Alert the directors", done: health.alerted === true, skipped: !!state && (ok ? "The connection is fine" : "Already told about this problem"), detail: "To tansc@, Cc angch@" },
    { name: "Tell the accountants what to clear", done: told > 0, skipped: !!state && (text(clear.message) ? "No accountant to tell" : "Nothing to clear"), detail: text(clear.message) },
  ];
  return runOf(r, now, "Daily QuickBooks check", runTrigger(r, "07:00"), facts);
}

// ── Alerts ──────────────────────────────────────────────────────────────────

const missedDetail = (out: number, inn: number) => `${count(inn, "missing clock-in")}, ${count(out, "missing clock-out")}`;
const TIMESHEET = { href: "/timesheet/overview", hrefLabel: "Open Timesheet" };

/** 21:00: the person who forgot. 08:30 the next morning: the directors. */
export function clockRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  if (r.jobId === ROLLUP_JOB) {
    const reached = typeof d.missed === "number";
    if (!reached && r.status !== "FAILED" && r.status !== "RUNNING") return null;
    const missed = num(d.missed);
    return runOf(r, now, "Morning summary to the directors", runTrigger(r), [
      startFact(r, now),
      { name: "Check the last 7 days", done: reached, detail: missed ? missedDetail(num(d.noClockOut), num(d.noClockIn)) : "Nothing missing" },
      {
        name: "Email the directors", done: missed > 0 && num(d.emailed) > 0,
        failed: missed > 0 && num(d.emailed) === 0 && "The summary email could not be sent. See Timesheet.",
        skipped: reached && "Nothing missing", detail: "To tansc@, Cc angch@",
      },
    ], TIMESHEET);
  }
  const reached = typeof d.missedClockIn === "number";
  const missed = num(d.missedClockIn) + num(d.missedClockOut);
  const sent = num(d.emailed);
  const people = strings(d.people);
  const failedFor = strings(d.emailFailed);
  return runOf(r, now, "Evening reminder", runTrigger(r, "21:00"), [
    startFact(r, now, "Start the 21:00 run"),
    { name: "Check today's clock-ins", done: reached, detail: missed ? `${missedDetail(num(d.missedClockOut), num(d.missedClockIn))}${people.length ? `: ${people.join(", ")}` : ""}` : "Nobody forgot" },
    {
      name: "Email each person", done: sent > 0,
      failed: missed > sent && reached && `${sent} of ${missed} sent${failedFor.length ? `. Not sent to: ${failedFor.join(", ")}` : ""}`,
      skipped: reached && "Nobody to remind", detail: `${sent} sent, Cc the directors`,
    },
  ], { ...TIMESHEET, ...(reached ? { subtitle: missed ? `${count(missed, "person", "people")} forgot` : "Nobody forgot" } : {}) });
}

export function complianceRun(r: RunRow, now: Date = new Date()): WorkflowExecution {
  const d = runDetails(r);
  const counts = obj(d.counts);
  const checked = obj(d.checked);
  const reached = !!d.counts;
  const findings = num(counts.high) + num(counts.medium) + num(counts.low);
  return runOf(r, now, "Weekly HR compliance check", runTrigger(r, "Monday 08:30"), [
    startFact(r, now, "Start the weekly run"),
    { name: "Check leave, MC and attendance", done: reached, detail: `${num(checked.staff)} staff and ${count(num(checked.interns), "intern")} checked` },
    { name: "List what needs attention", done: reached, detail: findings ? `${num(counts.high)} high, ${num(counts.medium)} medium, ${num(counts.low)} low` : "No issues found" },
    {
      name: "Email the directors", done: num(d.emailed) > 0, skipped: d.dryRun === true && "Test run: nothing is sent",
      failed: reached && d.dryRun !== true && num(d.emailed) === 0 && "The email could not be sent.", detail: "To tansc@, Cc angch@",
    },
  ], reached ? { subtitle: count(findings, "finding") } : {});
}

/** Weekends and public holidays only: null on a working day, when there is nothing to send. */
export function offDayHoursRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  if (d.skipped && typeof d.skipped === "string") return null;
  const day = text(d.dayLabel);
  const sent = num(d.sent);
  const failed = strings(d.emailErrors);
  return runOf(r, now, day ?? "Off day hours reminder", runTrigger(r, "17:30"), [
    startFact(r, now, "Start the 17:30 run"),
    { name: "Find who has not logged hours", done: !!day, detail: `${num(d.skipped)} left out: on leave, or hours already logged` },
    { name: "Email each person", failed: failed.length > 0 && `${sent} sent, ${failed.length} failed: ${failed.join("; ")}`, done: sent > 0, skipped: !!day && "Nobody to remind", detail: `${sent} sent, Cc the directors` },
  ], day ? { subtitle: `${count(sent, "reminder")} sent` } : {});
}

/** Birthdays and who is away: in-app and phone notices to the directors. Null on a day with neither. */
export function morningNoticesRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  const reached = typeof d.birthdays === "number";
  const [birthdays, away] = [num(d.birthdays), num(d.away)];
  if (r.status !== "FAILED" && r.status !== "RUNNING" && !birthdays && !away) return null;
  return runOf(r, now, "Morning notices", runTrigger(r), [
    startFact(r, now),
    { name: "Birthdays today", done: num(d.birthdayNotified) > 0, skipped: reached && (birthdays ? "Already told today" : "No birthday today"), detail: count(birthdays, "birthday") },
    { name: "On MC or leave today", done: num(d.awayNotified) > 0, skipped: reached && (away ? "Already told today" : "Nobody away"), detail: `${count(away, "person", "people")} away` },
  ], { subtitle: [birthdays && count(birthdays, "birthday"), away && `${count(away, "person", "people")} away`].filter(Boolean).join(" · ") || undefined, href: "/calendar", hrefLabel: "Open the calendar" });
}
