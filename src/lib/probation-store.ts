/**
 * Probation and CCP, database side (rules: src/lib/probation.ts). One place decides a probation, on
 * every path: the emailed Pass / Fail link, the person page and the apps.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { isInternEmployee } from "./leave-policy";
import {
  ccpView,
  DEFAULT_PROBATION_MONTHS,
  dayKey,
  prettyDay,
  initialProbation,
  probationApplies,
  probationReviewDue,
  probationView,
  sgtDayKey,
  type CcpView,
  type ProbationView,
} from "./probation";
import { sendProbationOutcomeEmail, sendProbationReviewEmail } from "./probation-email";
import { notifyApprovers } from "./admin-alerts";
import { isDemoEmail } from "./demo-guard";
import { probationChange } from "./staff-history";
import { recordStaffHistory } from "./staff-history-store";

export const PROBATION_SELECT = {
  id: true,
  name: true,
  email: true,
  employeeId: true,
  status: true,
  employmentType: true,
  startDate: true,
  endDate: true,
  probationStart: true,
  probationEnd: true,
  probationStatus: true,
  probationDecidedAt: true,
  probationDecidedBy: true,
  probationReviewSentAt: true,
  ccp: true,
  ccpStart: true,
  ccpEnd: true,
  userId: true,
  user: { select: { roles: true } },
} satisfies Prisma.EmployeeSelect;

export type ProbationRow = Prisma.EmployeeGetPayload<{ select: typeof PROBATION_SELECT }>;

type PersonFields = Pick<ProbationRow, "email" | "employmentType" | "startDate" | "probationStart" | "probationEnd" | "probationStatus"> & {
  user?: { roles: string[] } | null;
};

/** The fields the pure rules need, from an employee row. */
export function probationPerson(e: PersonFields) {
  return {
    email: e.email,
    isIntern: isInternEmployee({ employmentType: e.employmentType, roles: e.user?.roles }),
    startDate: e.startDate,
    probationStart: e.probationStart,
    probationEnd: e.probationEnd,
    probationStatus: e.probationStatus,
  };
}

export interface ProbationJson {
  /** Staff who are not directors. False for interns and the directors. */
  applies: boolean;
  phase: ProbationView["phase"];
  /** True while leave and MC are unpaid. */
  restricted: boolean;
  start: string | null;
  end: string | null;
  daysLeft: number;
  label: string;
  detail: string;
  decidedAt: string | null;
  decidedBy: string | null;
  /** A director can pass or fail it now. */
  canDecide: boolean;
}

/** The one JSON shape for the web card and both apps. */
export function probationJson(e: PersonFields & Partial<Pick<ProbationRow, "probationDecidedAt" | "probationDecidedBy">>, today = sgtDayKey()): ProbationJson {
  const person = probationPerson(e);
  const v = probationView(person, today);
  return {
    applies: probationApplies(person),
    phase: v.phase,
    restricted: v.restricted,
    start: v.start,
    end: v.end,
    daysLeft: v.daysLeft,
    label: v.label,
    detail: v.detail,
    decidedAt: e.probationDecidedAt ? e.probationDecidedAt.toISOString() : null,
    decidedBy: e.probationDecidedBy ?? null,
    canDecide: v.phase === "ON_PROBATION" || v.phase === "REVIEW_DUE",
  };
}

export function ccpJson(e: Pick<ProbationRow, "ccp" | "startDate" | "ccpStart" | "ccpEnd">, today = sgtDayKey()): CcpView {
  return ccpView(e, today);
}

/** Default probation for new staff, in months (Settings → Leave Policy). */
export async function getProbationMonths(): Promise<number> {
  try {
    const s = await prisma.companySettings.findUnique({ where: { id: "company_settings" }, select: { probationMonths: true } });
    return s?.probationMonths ?? DEFAULT_PROBATION_MONTHS;
  } catch {
    return DEFAULT_PROBATION_MONTHS;
  }
}

/** Probation fields for a new employee row (null for interns and directors). */
export async function newEmployeeProbation(p: { email: string; isIntern: boolean; startDate: Date | null }) {
  const init = initialProbation(p, await getProbationMonths());
  return {
    probationStart: init.start ? new Date(`${init.start}T00:00:00.000Z`) : null,
    probationEnd: init.end ? new Date(`${init.end}T00:00:00.000Z`) : null,
    probationStatus: init.status,
  };
}

/** Is this person's leave unpaid today because of probation? */
export async function isEmployeeOnProbation(employeeId: string): Promise<boolean> {
  const e = await prisma.employee.findUnique({
    where: { id: employeeId },
    select: { email: true, employmentType: true, startDate: true, probationStart: true, probationEnd: true, probationStatus: true, user: { select: { roles: true } } },
  });
  return !!e && probationView(probationPerson(e)).restricted;
}

/** Audit log actions: was the staff member emailed the outcome? Read by the workflow's Execution tab. */
export const OUTCOME_EMAIL_SENT = "PROBATION_OUTCOME_EMAILED";
export const OUTCOME_EMAIL_FAILED = "PROBATION_OUTCOME_EMAIL_FAILED";

async function logOutcomeEmail(employeeId: string, sent: boolean) {
  await prisma.auditLog
    .create({ data: { action: sent ? OUTCOME_EMAIL_SENT : OUTCOME_EMAIL_FAILED, entity: "Employee", entityId: employeeId } })
    .catch((err) => console.error("[probation] outcome email not logged:", err instanceof Error ? err.message : err));
}

export type ProbationDecision = "PASS" | "FAIL";

export interface DecideResult {
  ok: boolean;
  /** Why nothing changed, when ok is false. */
  reason?: "NOT_FOUND" | "NOT_ON_PROBATION" | "EXEMPT";
  name?: string;
}

/**
 * Pass or fail a probation. Pass ends it: paid leave and paid MC apply from then on. Fail
 * terminates the account (status TERMINATED, which blocks sign-in and ends open sessions; the end
 * date is set to today when none is on file). Applied once: a second call finds nothing to decide.
 */
export async function decideProbation(employeeId: string, decision: ProbationDecision, by: { name: string; userId?: string | null }): Promise<DecideResult> {
  const e = await prisma.employee.findUnique({ where: { id: employeeId }, select: PROBATION_SELECT });
  if (!e) return { ok: false, reason: "NOT_FOUND" };
  if (!probationApplies(probationPerson(e))) return { ok: false, reason: "EXEMPT", name: e.name };
  if (e.probationStatus !== "ON_PROBATION") return { ok: false, reason: "NOT_ON_PROBATION", name: e.name };

  const now = new Date();
  const today = new Date(`${sgtDayKey(now)}T00:00:00.000Z`);
  const claimed = await prisma.$transaction(async (tx) => {
    const r = await tx.employee.updateMany({
      where: { id: employeeId, probationStatus: "ON_PROBATION" },
      data: {
        probationStatus: decision === "PASS" ? "PASSED" : "FAILED",
        probationDecidedAt: now,
        probationDecidedBy: by.name,
        ...(decision === "FAIL" ? { status: "TERMINATED", endDate: e.endDate ?? today } : {}),
      },
    });
    if (r.count === 0) return false;
    await tx.auditLog.create({
      data: {
        userId: by.userId ?? null,
        action: decision === "PASS" ? "PROBATION_PASSED" : "PROBATION_FAILED",
        entity: "Employee",
        entityId: employeeId,
        oldValue: { probationStatus: e.probationStatus, status: e.status, endDate: dayKey(e.endDate) },
        newValue: { probationStatus: decision === "PASS" ? "PASSED" : "FAILED", status: decision === "FAIL" ? "TERMINATED" : e.status, decidedBy: by.name },
      },
    });
    // The other Pass / Fail links for this person are spent.
    await tx.approvalToken.updateMany({ where: { kind: "PROBATION", targetId: employeeId, consumedAt: null }, data: { consumedAt: now, action: decision.toLowerCase() } });
    return true;
  });
  if (!claimed) return { ok: false, reason: "NOT_ON_PROBATION", name: e.name };
  await recordStaffHistory(employeeId, [probationChange(decision)], by.name);

  try {
    if (decision === "PASS" && e.userId && !isDemoEmail(e.email)) {
      await prisma.notification.create({
        data: {
          userId: e.userId,
          title: "Probation passed",
          message: "You have passed your probation. Paid annual leave and paid MC now apply.",
          type: "PROBATION_PASSED",
          link: "/profile",
        },
      });
    }
  } catch (err) {
    console.error("[probation] outcome notice failed:", err instanceof Error ? err.message : err);
  }
  try {
    await sendProbationOutcomeEmail({ name: e.name, email: e.email, start: dayKey(e.probationStart), end: dayKey(e.probationEnd) }, decision, by.name);
    await logOutcomeEmail(e.id, true);
  } catch (err) {
    console.error("[probation] outcome email failed:", err instanceof Error ? err.message : err);
    await logOutcomeEmail(e.id, false);
  }
  return { ok: true, name: e.name };
}

/**
 * Morning run (08:30 SGT roll-up): email the directors a Pass / Fail request for every staff member
 * whose probation has ended with no decision, and again every 7 days until one is made. Never throws.
 */
export async function sendProbationReviews(now: Date = new Date()): Promise<{ probationDue: number; probationEmailed: number; probationFailed?: string[]; probationError?: string }> {
  try {
    const rows = await prisma.employee.findMany({
      where: { probationStatus: "ON_PROBATION", status: { in: ["ACTIVE", "ON_LEAVE"] } },
      select: PROBATION_SELECT,
    });
    let due = 0;
    let emailed = 0;
    const failed: string[] = [];
    for (const e of rows) {
      if (!probationReviewDue({ ...probationPerson(e), probationReviewSentAt: e.probationReviewSentAt }, now)) continue;
      if (isDemoEmail(e.email)) continue;
      due++;
      try {
        await sendProbationReviewEmail({ id: e.id, name: e.name, employeeId: e.employeeId, start: dayKey(e.probationStart), end: dayKey(e.probationEnd) });
        await prisma.employee.update({ where: { id: e.id }, data: { probationReviewSentAt: now } });
        const ended = sgtDayKey(now) > (dayKey(e.probationEnd) ?? "");
        await notifyApprovers({
          title: "Probation review: approve or reject",
          message: ended
            ? `${e.name}'s probation has ended. Approve (Confirmed) or reject (Terminated) it on their staff page.`
            : `${e.name}'s probation ends on ${prettyDay(dayKey(e.probationEnd))}. Review their performance and approve (Confirmed) or reject (Terminated).`,
          type: "PROBATION_REVIEW",
          link: `/employees/${e.id}`,
        });
        emailed++;
      } catch (err) {
        console.error(`[probation] review email for ${e.employeeId} failed:`, err instanceof Error ? err.message : err);
        failed.push(e.name);
      }
    }
    return { probationDue: due, probationEmailed: emailed, ...(failed.length ? { probationFailed: failed } : {}) };
  } catch (err) {
    console.error("[probation] review run failed:", err instanceof Error ? err.message : err);
    return { probationDue: 0, probationEmailed: 0, probationError: "The probation check could not finish. See the server log." };
  }
}
