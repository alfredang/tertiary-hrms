/**
 * Loads an Agentic Workflow's execution history and status. Rules: src/lib/workflow-execution-rule.ts.
 * Sources: the run log (CronJobRun), the probation dates on Employee, the requests, the audit log (emails sent
 * or failed), Payslip, BankTransaction and BankReconciliation. Read-only. No pay or bank amounts are returned.
 */
import { prisma } from "./prisma";
import { isDemoEmail } from "./demo-guard";
import { isInternEmployee } from "./leave-policy";
import { dayKey, probationApplies } from "./probation";
import { OUTCOME_EMAIL_FAILED, OUTCOME_EMAIL_SENT, PROBATION_SELECT, probationPerson } from "./probation-store";
import {
  canBeEmailed, flowStatus, isRequestWorkflowId, payslipItem, payslipRun, PAYSLIP_SEND_JOB, probationItem, probationRun, ROLLUP_JOB, runDetails, RUN_LATE_MS, sortExecutions, WEEKLY_LATE_MS,
  type FlowStatus, type RequestWorkflowId, type RunRow, type WorkflowExecution, type WorkflowId,
} from "./workflow-execution-rule";
import {
  BANK_IMPORT_JOB, bankImportRun, CLOCK_REMINDER_JOB, clockRun, COMPLIANCE_JOB, complianceRun, CPF_UPLOAD_JOB, cpfMonthItem, cpfUploadRun, importBatchItem,
  INTERN_END_JOB, internEndRun, leaveResetRun, morningNoticesRun, PAYROLL_CRON_JOB, PAYROLL_GENERATE_JOB, payrollRun,
  QUICKBOOKS_JOB, quickbooksRun, RECONCILIATION_JOB, reconciliationFailedRun, reconciliationItem,
} from "./job-workflow-rule";
import { appraisalItem, appraisalRun } from "./appraisal-workflow-rule";
import { datesOf, parties } from "./appraisal-store";
import { getScheduleConfig } from "./woods-square-schedule";
import { WOODS_SQUARE_JOB, woodsSquareExecutions, woodsSquareStatus } from "./woods-square-workflow";
import { isWeekly, runName, schedulesOf, type WorkflowSchedule } from "./workflow-schedules";
import { timeOffReasonLabel, timeOffWhen } from "./time-off";
import { leaveDisplayName } from "./calendar-details";
import { linkWithRequest } from "./notification-relevance";
import { prettyDay } from "./probation";
import { APPROVAL_EMAIL_FAILED, APPROVAL_EMAIL_SENT, DECISION_EMAIL_FAILED, DECISION_EMAIL_SENT, type RequestEntity } from "./request-email-log";
import { isMcRequest, requestFlowStatus, requestItem, type EmailRecord, type RequestItem } from "./request-workflow-rule";
import { formatCurrency } from "./utils";

/** Runs and payslips are listed for this long; decided probations for 6 months. */
const KEEP_DAYS = 90;
const DECIDED_DAYS = 180;
/** Requests are listed for a year; one still waiting is always listed. */
const REQUEST_DAYS = 365;
const daysAgo = (now: Date, n: number) => new Date(now.getTime() - n * 86_400_000);
const present = (e: WorkflowExecution | null): e is WorkflowExecution => !!e;

const RUN_SELECT = { id: true, jobId: true, status: true, trigger: true, startedAt: true, finishedAt: true, details: true, error: true, summary: true } as const;

async function runs(jobIds: string[], now: Date, keepDays = KEEP_DAYS): Promise<RunRow[]> {
  return prisma.cronJobRun.findMany({ where: { jobId: { in: jobIds }, startedAt: { gte: daysAgo(now, keepDays) } }, select: RUN_SELECT, orderBy: { startedAt: "desc" } });
}

async function probationExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, people] = await Promise.all([
    runs([ROLLUP_JOB], now),
    prisma.employee.findMany({
      where: { OR: [{ probationStatus: "ON_PROBATION" }, { probationDecidedAt: { gte: daysAgo(now, DECIDED_DAYS) } }] },
      select: PROBATION_SELECT,
    }),
  ]);
  // Someone who left while still on probation has nothing left to decide.
  const rows = people.filter(
    (e) => probationApplies(probationPerson(e)) && (e.probationStatus !== "ON_PROBATION" || e.status === "ACTIVE" || e.status === "ON_LEAVE"),
  );
  const logs = rows.length
    ? await prisma.auditLog.findMany({
        where: { entity: "Employee", entityId: { in: rows.map((e) => e.id) }, action: { in: [OUTCOME_EMAIL_SENT, OUTCOME_EMAIL_FAILED] } },
        select: { entityId: true, action: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      })
    : [];
  const outcome = new Map(logs.map((l) => [l.entityId, { sent: l.action === OUTCOME_EMAIL_SENT, at: l.createdAt }]));
  return [
    ...rows.map((e) => {
      const o = outcome.get(e.id);
      return probationItem({
        id: e.id, name: e.name, start: dayKey(e.probationStart), end: dayKey(e.probationEnd), probationStatus: e.probationStatus,
        reviewSentAt: e.probationReviewSentAt, decidedAt: e.probationDecidedAt, decidedBy: e.probationDecidedBy,
        // Put back on probation and decided again: an older outcome email is not this decision's.
        outcome: o && e.probationDecidedAt && o.at >= e.probationDecidedAt ? o : null,
      }, now);
    }),
    ...runRows.map((r) => probationRun(r, now)).filter(present),
  ];
}

/** Stored at the server's midnight of the 1st: 14 hours on is the same month in every time zone (monthRange()). */
const payMonth = (start: Date) => new Date(start.getTime() + 14 * 3600_000).toISOString().slice(0, 7);

async function payslipExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, payslips] = await Promise.all([
    runs([ROLLUP_JOB, PAYSLIP_SEND_JOB], now),
    prisma.payslip.findMany({
      where: { OR: [{ payPeriodStart: { gte: daysAgo(now, KEEP_DAYS + 31) } }, { emailedAt: { gte: daysAgo(now, KEEP_DAYS) } }] },
      select: {
        id: true, payPeriodStart: true, source: true, createdAt: true, emailedAt: true,
        employee: { select: { id: true, name: true, email: true, status: true, employmentType: true, user: { select: { roles: true } } } },
      },
    }),
  ]);
  return [
    ...payslips
      .filter((p) => !isDemoEmail(p.employee.email))
      .map((p) => payslipItem({
        id: p.id, employeeDbId: p.employee.id, name: p.employee.name,
        intern: isInternEmployee({ employmentType: p.employee.employmentType, roles: p.employee.user?.roles }),
        month: payMonth(p.payPeriodStart),
        source: p.source, createdAt: p.createdAt, emailedAt: p.emailedAt,
        active: p.employee.status === "ACTIVE" || p.employee.status === "ON_LEAVE",
        hasEmail: canBeEmailed(p.employee.email),
      }, now))
      .filter(present),
    ...runRows.map((r) => payslipRun(r, now)).filter(present),
  ];
}

// ── Requests that need a director's approval ────────────────────────────────

const PERSON = { select: { name: true, email: true, user: { select: { email: true } } } } as const;
const APPROVER = { select: { name: true } } as const;
type Person = { name: string; email: string; user: { email: string } | null };
type RequestRow = Pick<RequestItem, "id" | "what" | "status" | "createdAt" | "decidedBy" | "href" | "paidAt"> & { employee: Person; approvedAt: Date | null; rejectedAt: Date | null };

const REQUEST_SOURCE: Record<RequestWorkflowId, { entity: RequestEntity; token: string }> = {
  "leave-application": { entity: "LeaveRequest", token: "LEAVE" },
  "mc-application": { entity: "LeaveRequest", token: "LEAVE" },
  "time-off": { entity: "TimeOffRequest", token: "TIME_OFF" },
  payback: { entity: "NplPayback", token: "NPL_PAYBACK" },
  "expense-claim": { entity: "ExpenseClaim", token: "EXPENSE" },
};
const dayCount = (n: number) => `${n} day${n <= 1 ? "" : "s"}`;
const dates = (from: Date, to: Date) => {
  const [a, b] = [dayKey(from), dayKey(to)];
  return a === b ? prettyDay(a) : `${prettyDay(a)} to ${prettyDay(b)}`;
};

async function requestRows(id: RequestWorkflowId, now: Date): Promise<RequestRow[]> {
  const where = { OR: [{ status: "PENDING" as const }, { createdAt: { gte: daysAgo(now, REQUEST_DAYS) } }] };
  const orderBy = { createdAt: "desc" as const };
  if (id === "expense-claim") {
    const claims = await prisma.expenseClaim.findMany({ where, orderBy, include: { employee: PERSON, approver: APPROVER, category: { select: { name: true } } } });
    return claims.map((c) => ({
      ...c, decidedBy: c.approver?.name ?? null, href: linkWithRequest("/expenses", c.id),
      what: `${c.category.name}, ${formatCurrency(Number(c.amount))}, ${prettyDay(dayKey(c.expenseDate))}`,
    }));
  }
  if (id === "time-off") {
    const rows = await prisma.timeOffRequest.findMany({ where, orderBy, include: { employee: PERSON, approver: APPROVER } });
    return rows.map((t) => ({
      ...t, decidedBy: t.approver?.name ?? null, href: linkWithRequest("/time-off", t.id),
      what: `${timeOffReasonLabel(t.reason)}, ${prettyDay(dayKey(t.date))}, ${timeOffWhen(t)}`,
    }));
  }
  if (id === "payback") {
    const rows = await prisma.nplPayback.findMany({ where, orderBy, include: { employee: PERSON, approver: APPROVER } });
    return rows.map((p) => ({
      ...p, decidedBy: p.approver?.name ?? null, href: linkWithRequest("/leave/payback", p.id),
      what: `Worked ${prettyDay(dayKey(p.workDate))} for ${prettyDay(dayKey(p.nplDate))}, ${dayCount(Number(p.days))}`,
    }));
  }
  const leave = await prisma.leaveRequest.findMany({ where, orderBy, include: { employee: PERSON, approver: APPROVER, leaveType: { select: { code: true, name: true } } } });
  return leave
    .filter((l) => isMcRequest(l.leaveType.code, l.reason) === (id === "mc-application"))
    .map((l) => ({
      ...l, decidedBy: l.approver?.name ?? null, href: linkWithRequest("/leave", l.id),
      what: `${leaveDisplayName(l.leaveType, l.reason)}, ${dates(l.startDate, l.endDate)}, ${dayCount(Number(l.days))}`,
    }));
}

async function requestExecutions(id: RequestWorkflowId, now: Date): Promise<WorkflowExecution[]> {
  const { entity, token } = REQUEST_SOURCE[id];
  const rows = (await requestRows(id, now)).filter((r) => !isDemoEmail(r.employee.email));
  const ids = rows.map((r) => r.id);
  const [logs, tokens] = ids.length
    ? await Promise.all([
        prisma.auditLog.findMany({
          where: { entity, entityId: { in: ids }, action: { in: [APPROVAL_EMAIL_SENT, APPROVAL_EMAIL_FAILED, DECISION_EMAIL_SENT, DECISION_EMAIL_FAILED] } },
          select: { entityId: true, action: true, createdAt: true }, orderBy: { createdAt: "asc" },
        }),
        // Before 25 Dec 2026 the email was not logged; its Approve link, made just before it, is the record.
        prisma.approvalToken.findMany({ where: { kind: token, targetId: { in: ids } }, select: { targetId: true, createdAt: true }, orderBy: { createdAt: "asc" } }),
      ])
    : [[], []];
  const toDirectors = new Map<string, EmailRecord>(tokens.map((t) => [t.targetId, { sent: true, at: t.createdAt }]));
  const toPerson = new Map<string, EmailRecord>();
  for (const l of logs) {
    const approval = l.action === APPROVAL_EMAIL_SENT || l.action === APPROVAL_EMAIL_FAILED;
    (approval ? toDirectors : toPerson).set(l.entityId, { sent: l.action === APPROVAL_EMAIL_SENT || l.action === DECISION_EMAIL_SENT, at: l.createdAt });
  }
  return rows.map((r) => {
    const decidedAt = r.status === "REJECTED" ? r.rejectedAt : r.approvedAt;
    const told = toPerson.get(r.id);
    return requestItem({
      id: r.id, workflow: id, name: r.employee.name, what: r.what, status: r.status, createdAt: r.createdAt, decidedAt, decidedBy: r.decidedBy,
      directorEmail: toDirectors.get(r.id) ?? null,
      // Set back to pending and decided again: an older decision email is not this decision's.
      decisionEmail: told && decidedAt && told.at >= decidedAt ? told : null,
      hasEmail: canBeEmailed(r.employee.user?.email || r.employee.email), paidAt: r.paidAt, href: r.href,
    }, now);
  });
}

async function requestStatus(id: RequestWorkflowId): Promise<FlowStatus> {
  const newest = { orderBy: { createdAt: "desc" as const }, select: { createdAt: true } };
  const last =
    id === "expense-claim" ? await prisma.expenseClaim.findFirst(newest)
    : id === "time-off" ? await prisma.timeOffRequest.findFirst(newest)
    : id === "payback" ? await prisma.nplPayback.findFirst(newest)
    : (await prisma.leaveRequest.findMany({ orderBy: newest.orderBy, take: 200, select: { createdAt: true, reason: true, leaveType: { select: { code: true } } } }))
        .find((l) => isMcRequest(l.leaveType.code, l.reason) === (id === "mc-application")) ?? null;
  const email = await prisma.auditLog.findFirst({
    where: { entity: REQUEST_SOURCE[id].entity, action: { in: [APPROVAL_EMAIL_SENT, APPROVAL_EMAIL_FAILED] } },
    orderBy: { createdAt: "desc" }, select: { action: true, createdAt: true },
  });
  return requestFlowStatus(last?.createdAt ?? null, email ? { sent: email.action === APPROVAL_EMAIL_SENT, at: email.createdAt } : null);
}

// ── Payroll and finance ─────────────────────────────────────────────────────

/** Months whose upload was not logged are read back from the payslips it made. */
async function cpfExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, payslips] = await Promise.all([
    runs([CPF_UPLOAD_JOB], now, REQUEST_DAYS),
    prisma.payslip.findMany({
      where: { source: "CPF", payPeriodStart: { gte: daysAgo(now, REQUEST_DAYS + 31) } },
      select: { payPeriodStart: true, createdAt: true, cpfSubmissionFileId: true, employee: { select: { email: true } } },
    }),
  ]);
  const logged = new Set(runRows.filter((r) => r.status === "SUCCESS").map((r) => {
    const d = runDetails(r);
    return `${d.year}-${String(d.month).padStart(2, "0")}`;
  }));
  const months = new Map<string, { month: string; payslips: number; filed: boolean; madeAt: Date }>();
  for (const p of payslips) {
    const month = payMonth(p.payPeriodStart);
    if (logged.has(month) || isDemoEmail(p.employee.email)) continue;
    const m = months.get(month) ?? { month, payslips: 0, filed: false, madeAt: p.createdAt };
    months.set(month, { month, payslips: m.payslips + 1, filed: m.filed || !!p.cpfSubmissionFileId, madeAt: p.createdAt < m.madeAt ? p.createdAt : m.madeAt });
  }
  return [...runRows.map((r) => cpfUploadRun(r, now)), ...Array.from(months.values()).map(cpfMonthItem)];
}

async function userNames(ids: (string | null)[]): Promise<Map<string, string>> {
  const wanted = Array.from(new Set(ids.filter((v): v is string => !!v)));
  if (!wanted.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true, email: true, employee: { select: { name: true } } } });
  return new Map(users.map((u) => [u.id, u.employee?.name || u.email]));
}

async function importExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, batches] = await Promise.all([
    runs([BANK_IMPORT_JOB], now, REQUEST_DAYS),
    prisma.bankTransaction.groupBy({
      by: ["importBatchId", "uploadedById"], where: { createdAt: { gte: daysAgo(now, REQUEST_DAYS) } },
      _count: { _all: true }, _min: { paymentDate: true, createdAt: true }, _max: { paymentDate: true },
    }),
  ]);
  const logged = new Set(runRows.map((r) => runDetails(r).batchId));
  const names = await userNames(batches.map((b) => b.uploadedById));
  return [
    ...runRows.map((r) => bankImportRun(r, now)),
    ...batches.filter((b) => !logged.has(b.importBatchId)).map((b) => importBatchItem({
      id: b.importBatchId, saved: b._count._all, from: dayKey(b._min.paymentDate), to: dayKey(b._max.paymentDate),
      createdAt: b._min.createdAt ?? now, by: b.uploadedById ? names.get(b.uploadedById) ?? null : null,
    })),
  ];
}

async function reconciliationExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, rows] = await Promise.all([
    runs([RECONCILIATION_JOB], now, REQUEST_DAYS),
    prisma.bankReconciliation.findMany({ where: { createdAt: { gte: daysAgo(now, REQUEST_DAYS) } }, orderBy: { createdAt: "desc" } }),
  ]);
  const [open, names] = await Promise.all([
    prisma.bankReconciliationItem.groupBy({ by: ["reconciliationId"], where: { reconciliationId: { in: rows.map((r) => r.id) }, status: { not: "MATCHED" }, reviewed: false }, _count: { _all: true } }),
    userNames(rows.map((r) => r.createdById)),
  ]);
  const toReview = new Map(open.map((o) => [o.reconciliationId, o._count._all]));
  // A run that failed after storing its reconciliation does not name it: it is the one stored while it ran.
  const runFor = (r: { id: string; trigger: string; createdAt: Date }) =>
    runRows.find((run) => runDetails(run).runId === r.id) ??
    runRows.find((run) => !runDetails(run).runId && !r.trigger.startsWith("MANUAL") && r.createdAt >= run.startedAt && (!run.finishedAt || r.createdAt <= run.finishedAt)) ?? null;
  const used = new Set<string>();
  const items = rows.map((r) => {
    const run = runFor(r);
    if (run) used.add(run.id);
    return reconciliationItem({
      id: r.id, from: dayKey(r.periodStart), to: dayKey(r.periodEnd), status: r.status, trigger: r.trigger, createdAt: r.createdAt, updatedAt: r.updatedAt,
      bankCount: r.bankCount, qbCount: r.qbCount, matched: r.matchedCount, toReview: toReview.get(r.id) ?? 0, error: r.error,
      by: r.createdById ? names.get(r.createdById) ?? null : null, run,
    }, now);
  });
  return [...items, ...runRows.filter((r) => !used.has(r.id)).map((r) => reconciliationFailedRun(r, now))];
}

async function inviteExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, invites] = await Promise.all([
    runs([WOODS_SQUARE_JOB], now, REQUEST_DAYS),
    prisma.habitapInviteLog.findMany({
      where: { createdAt: { gte: daysAgo(now, REQUEST_DAYS) } }, orderBy: { createdAt: "asc" },
      select: { id: true, name: true, email: true, fromDate: true, toDate: true, status: true, error: true, createdAt: true },
    }),
  ]);
  return woodsSquareExecutions(invites, runRows, now);
}

/** Everyone in a year that has started, and the mornings on which something went out. */
async function appraisalExecutions(now: Date): Promise<WorkflowExecution[]> {
  const [runRows, rows] = await Promise.all([
    runs([ROLLUP_JOB], now, REQUEST_DAYS),
    prisma.appraisal.findMany({
      where: { cycle: { status: { not: "DRAFT" }, launchedAt: { gte: daysAgo(now, REQUEST_DAYS) } } },
      select: { id: true, employeeId: true, reviewerId: true, formSentAt: true, stageSince: true, managerSignedAt: true, staffSignedAt: true, completedAt: true, pdfEmailedAt: true, cycle: true },
    }),
  ]);
  const [people, logs] = await Promise.all([
    parties(rows.flatMap((r) => [r.employeeId, r.reviewerId])),
    prisma.auditLog.findMany({
      where: { entity: "Appraisal", entityId: { in: rows.map((r) => r.id) }, action: { in: ["APPRAISAL_REVIEW_EMAIL_SENT", "APPRAISAL_REVIEW_EMAIL_FAILED", "APPRAISAL_PDF_EMAIL_FAILED"] } },
      select: { entityId: true, action: true, createdAt: true }, orderBy: { createdAt: "asc" },
    }),
  ]);
  const review = new Map(logs.filter((l) => l.action.startsWith("APPRAISAL_REVIEW")).map((l) => [l.entityId, { sent: l.action.endsWith("SENT"), at: l.createdAt }]));
  const pdfFailed = new Set(logs.filter((l) => l.action === "APPRAISAL_PDF_EMAIL_FAILED").map((l) => l.entityId));
  return [
    ...rows.map((r) => appraisalItem({
      ...r, heldUntil: r.formSentAt ? null : r.stageSince, name: people.get(r.employeeId)?.name ?? "Unknown", manager: people.get(r.reviewerId)?.name ?? "Unknown", title: r.cycle.title, launchedAt: r.cycle.launchedAt,
      dates: datesOf(r.cycle), closed: r.cycle.status === "CLOSED", reviewEmail: review.get(r.id) ?? null, pdfFailed: pdfFailed.has(r.id),
    }, now)),
    ...runRows.map((r) => appraisalRun(r, now)).filter(present),
  ];
}

/** Workflows whose whole history is their run log. */
const RUN_WORKFLOWS: Partial<Record<WorkflowId, { jobs: string[]; rule: (r: RunRow, now: Date) => WorkflowExecution | null; keepDays?: number }>> = {
  "internship-end": { jobs: [INTERN_END_JOB], rule: internEndRun },
  "annual-leave-reset": { jobs: [ROLLUP_JOB], rule: leaveResetRun, keepDays: REQUEST_DAYS },
  "month-end-payroll": { jobs: [ROLLUP_JOB, PAYROLL_CRON_JOB, PAYROLL_GENERATE_JOB], rule: payrollRun, keepDays: REQUEST_DAYS },
  "quickbooks-check": { jobs: [QUICKBOOKS_JOB], rule: quickbooksRun },
  "clock-in-out": { jobs: [CLOCK_REMINDER_JOB, ROLLUP_JOB], rule: clockRun },
  "hr-compliance": { jobs: [COMPLIANCE_JOB], rule: complianceRun, keepDays: REQUEST_DAYS },
  "morning-notices": { jobs: [ROLLUP_JOB], rule: morningNoticesRun },
};
const OWN_LOADER: Partial<Record<WorkflowId, (now: Date) => Promise<WorkflowExecution[]>>> = {
  "probation-confirmation": probationExecutions,
  "annual-appraisal": appraisalExecutions,
  "monthly-payslip": payslipExecutions,
  "cpf-submission": cpfExecutions,
  "bank-statement-import": importExecutions,
  "bank-reconciliation": reconciliationExecutions,
  "woods-square-invite": inviteExecutions,
};

export async function loadWorkflowExecutions(id: WorkflowId, now: Date = new Date()): Promise<WorkflowExecution[]> {
  if (isRequestWorkflowId(id)) return sortExecutions(await requestExecutions(id, now));
  const log = RUN_WORKFLOWS[id];
  if (log) return sortExecutions((await runs(log.jobs, now, log.keepDays)).map((r) => log.rule(r, now)).filter(present));
  return sortExecutions((await OWN_LOADER[id]?.(now)) ?? []);
}

// ── Status ──────────────────────────────────────────────────────────────────

/** Is the job behind this row of the timetable being called? The same answer on Schedules and on the workflow page. */
export async function loadScheduleStatus(s: WorkflowSchedule, now: Date = new Date()): Promise<FlowStatus> {
  if (s.workflow === "woods-square-invite") return woodsSquareStatus(await getScheduleConfig(), now);
  const latest = await prisma.cronJobRun.findMany({ where: { jobId: s.jobId }, orderBy: { startedAt: "desc" }, take: 5, select: { status: true, startedAt: true, error: true, summary: true, details: true } });
  // A test run (?dryRun=1) sends nothing, so it does not show that the schedule works.
  const last = latest.find((r) => (r.details as { dryRun?: unknown } | null)?.dryRun !== true) ?? null;
  if (s.workflow === "internship-end") {
    const settings = await prisma.companySettings.findFirst({ select: { autoDeactivateInterns: true } });
    if (!settings?.autoDeactivateInterns) return { state: "stopped", detail: "Turned off in Settings → Cron Jobs (Auto-deactivate expired interns).", lastRunAt: last?.startedAt.toISOString() ?? null };
  }
  return flowStatus(last, now, { run: runName(s), lateMs: isWeekly(s) ? WEEKLY_LATE_MS : RUN_LATE_MS });
}

/** Scheduled workflows follow the timetable; the others start with a request or an upload. */
export async function loadFlowStatus(id: WorkflowId, now: Date = new Date()): Promise<FlowStatus> {
  if (isRequestWorkflowId(id)) return requestStatus(id);
  const schedules = schedulesOf(id);
  if (!schedules.length) return uploadStatus(id);
  const all = await Promise.all(schedules.map((s) => loadScheduleStatus(s, now)));
  const lastRunAt = all.map((s) => s.lastRunAt).filter((v): v is string => !!v).sort().pop() ?? null;
  const stopped = all.filter((s) => s.state === "stopped");
  if (stopped.length) return { state: "stopped", detail: Array.from(new Set(stopped.map((s) => s.detail))).join(" "), lastRunAt };
  return { ...all[0], lastRunAt };
}

async function uploadStatus(id: WorkflowId): Promise<FlowStatus> {
  const cpf = id === "cpf-submission";
  const newest = { orderBy: { createdAt: "desc" as const }, select: { createdAt: true } };
  const [run, made] = await Promise.all([
    prisma.cronJobRun.findFirst({ where: { jobId: cpf ? CPF_UPLOAD_JOB : BANK_IMPORT_JOB }, orderBy: { startedAt: "desc" }, select: { startedAt: true } }),
    cpf ? prisma.payslip.findFirst({ where: { source: "CPF" }, ...newest }) : prisma.bankTransaction.findFirst(newest),
  ]);
  const last = Math.max(run?.startedAt.getTime() ?? 0, made?.createdAt.getTime() ?? 0);
  return { state: "active", detail: "Starts when a statement is uploaded.", lastRunAt: last ? new Date(last).toISOString() : null };
}
