/**
 * Was a request's email sent? (Alfred, 25 Dec 2026) Kept in the audit log for the Execution tab of the
 * Applications workflows (leave, MC, time off, payback, expense claim). Never throws: a missing log
 * line must not stop the request or the decision.
 */
import { prisma } from "./prisma";

export type RequestEntity = "LeaveRequest" | "ExpenseClaim" | "NplPayback" | "TimeOffRequest";

/** The approval request to the directors, and the decision to the person who asked. */
export const APPROVAL_EMAIL_SENT = "APPROVAL_EMAIL_SENT";
export const APPROVAL_EMAIL_FAILED = "APPROVAL_EMAIL_FAILED";
export const DECISION_EMAIL_SENT = "DECISION_EMAIL_SENT";
export const DECISION_EMAIL_FAILED = "DECISION_EMAIL_FAILED";

export async function logRequestEmail(entity: RequestEntity, entityId: string, email: "APPROVAL" | "DECISION", sent: boolean): Promise<void> {
  try {
    await prisma.auditLog.create({ data: { action: `${email}_EMAIL_${sent ? "SENT" : "FAILED"}`, entity, entityId } });
  } catch (err) {
    console.error("[request-email-log] not logged:", err instanceof Error ? err.message : err);
  }
}
