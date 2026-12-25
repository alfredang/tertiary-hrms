/**
 * Loads an Agentic Workflow's execution history and status. Rules: src/lib/workflow-execution-rule.ts.
 * Sources: the run log (CronJobRun), the probation dates on Employee with the audit log's outcome email,
 * and Payslip.emailedAt. Read-only. No pay amounts are returned.
 */
import { prisma } from "./prisma";
import { isDemoEmail } from "./demo-guard";
import { isInternEmployee } from "./leave-policy";
import { dayKey, probationApplies } from "./probation";
import { OUTCOME_EMAIL_FAILED, OUTCOME_EMAIL_SENT, PROBATION_SELECT, probationPerson } from "./probation-store";
import {
  canBeEmailed, flowStatus, payslipItem, payslipRun, PAYSLIP_SEND_JOB, probationItem, probationRun, ROLLUP_JOB, sortExecutions,
  type FlowStatus, type WorkflowExecution, type WorkflowId,
} from "./workflow-execution-rule";

/** Runs and payslips are listed for this long; decided probations for 6 months. */
const KEEP_DAYS = 90;
const DECIDED_DAYS = 180;
const daysAgo = (now: Date, n: number) => new Date(now.getTime() - n * 86_400_000);
const present = (e: WorkflowExecution | null): e is WorkflowExecution => !!e;

const RUN_SELECT = { id: true, jobId: true, status: true, trigger: true, startedAt: true, finishedAt: true, details: true, error: true } as const;

async function runs(jobIds: string[], now: Date) {
  return prisma.cronJobRun.findMany({ where: { jobId: { in: jobIds }, startedAt: { gte: daysAgo(now, KEEP_DAYS) } }, select: RUN_SELECT, orderBy: { startedAt: "desc" } });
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
        // Stored at the server's midnight of the 1st: 14 hours on is the same month in every time zone (monthRange()).
        month: new Date(p.payPeriodStart.getTime() + 14 * 3600_000).toISOString().slice(0, 7),
        source: p.source, createdAt: p.createdAt, emailedAt: p.emailedAt,
        active: p.employee.status === "ACTIVE" || p.employee.status === "ON_LEAVE",
        hasEmail: canBeEmailed(p.employee.email),
      }, now))
      .filter(present),
    ...runRows.map((r) => payslipRun(r, now)).filter(present),
  ];
}

export async function loadWorkflowExecutions(id: WorkflowId, now: Date = new Date()): Promise<WorkflowExecution[]> {
  return sortExecutions(await (id === "monthly-payslip" ? payslipExecutions(now) : probationExecutions(now)));
}

/** Both workflows run in the 08:30 roll-up, so they share its status. */
export async function loadFlowStatus(now: Date = new Date()): Promise<FlowStatus> {
  const last = await prisma.cronJobRun.findFirst({ where: { jobId: ROLLUP_JOB }, orderBy: { startedAt: "desc" }, select: { status: true, startedAt: true, error: true } });
  return flowStatus(last, now);
}
