/**
 * The request workflows (Alfred, 25 Dec 2026): Leave Application, MC Application, Time Off, Payback
 * and Expense Claim. Each request is one execution and needs a director's approval. Pure, no database; the loader
 * is src/lib/workflow-executions.ts.
 */
import { INTERN_MC_REASON_PREFIX } from "./leave-month-figures";
import { isMedicalLeaveCode, NPL_CODE } from "./leave-policy";
import { prettyDay, sgtDayKey } from "./probation";
import { buildExecution, settleSteps, type FlowStatus, type RequestWorkflowId, type WorkflowExecution } from "./workflow-execution-rule";

/** An MC, or an MC filed as No Pay Leave (interns, and staff on probation). */
export function isMcRequest(code: string, reason: string | null | undefined): boolean {
  return isMedicalLeaveCode(code) || (code === NPL_CODE && (reason ?? "").trim().startsWith(INTERN_MC_REASON_PREFIX));
}

export interface EmailRecord {
  sent: boolean;
  at: Date;
}

export interface RequestItem {
  id: string;
  workflow: RequestWorkflowId;
  name: string;
  /** What was asked for: "Annual Leave, 3 Dec 2026 to 5 Dec 2026, 3 days". */
  what: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED" | "PAID";
  createdAt: Date;
  decidedAt: Date | null;
  /** Null when it was decided with the link in the email, which does not say who clicked. */
  decidedBy: string | null;
  /** Null = no record of the email. */
  directorEmail: EmailRecord | null;
  decisionEmail: EmailRecord | null;
  hasEmail: boolean;
  paidAt?: Date | null;
  href: string;
}

const RESULT: Record<RequestWorkflowId, { step: string; approved: string; rejected: string }> = {
  "leave-application": { step: "Update the leave balance", approved: "Leave taken from the balance and shown on the calendar", rejected: "The days held go back to the balance" },
  "mc-application": { step: "Update the MC record", approved: "MC recorded and shown on the calendar", rejected: "The days held go back to the balance" },
  "time-off": { step: "Update the time off", approved: "Time off confirmed and shown on the calendar", rejected: "Nothing changes" },
  payback: { step: "Update the payback", approved: "The day is added back to the month's pay", rejected: "Nothing changes" },
  "expense-claim": { step: "Update the claim", approved: "The claim is approved for payment", rejected: "The claim is closed" },
};
const STATUS_WORD: Record<RequestItem["status"], string> = {
  PENDING: "Waiting for a director", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled", PAID: "Approved, payment received",
};
/** The email goes out as the request is saved; after this long without one, something went wrong. */
const EMAIL_WAIT_MS = 10 * 60_000;

/** One request, from the day it was submitted to the email with the decision. */
export function requestItem(r: RequestItem, now: Date = new Date()): WorkflowExecution {
  const approved = r.status === "APPROVED" || r.status === "PAID";
  const decided = approved || r.status === "REJECTED";
  const cancelled = r.status === "CANCELLED";
  const closed = decided || cancelled;
  const emailMissing = !r.directorEmail && now.getTime() - r.createdAt.getTime() > EMAIL_WAIT_MS;
  const result = RESULT[r.workflow];
  const steps = settleSteps([
    { name: "Request submitted", done: r.createdAt, detail: r.what },
    {
      name: "Email the directors",
      done: r.directorEmail?.sent && r.directorEmail.at,
      // Once it is decided or cancelled, a missing email no longer needs anyone's attention.
      failed: !closed && (r.directorEmail?.sent === false || emailMissing) && "The approval email was not sent. Decide it in the HRMS or the app.",
      skipped: closed && (r.directorEmail ? "Not sent; handled without it" : "No record of this email"),
      detail: r.directorEmail?.sent ? "To tansc@, Cc angch@" : null,
    },
    {
      name: "A director decides",
      done: decided && (r.decidedAt ?? true),
      skipped: cancelled && "Cancelled before a decision",
      detail: decided ? `${approved ? "Approved" : "Rejected"}${r.decidedBy ? ` by ${r.decidedBy}` : " with the link in the email"}` : "Approve or Reject, by email, in the HRMS or in the app",
    },
    {
      name: result.step,
      done: decided && (r.decidedAt ?? true),
      skipped: cancelled && "Nothing to update",
      detail: decided ? (approved ? result.approved : result.rejected) : null,
    },
    {
      name: "Email the person",
      done: r.decisionEmail?.sent && r.decisionEmail.at,
      failed: r.decisionEmail?.sent === false && "The decision email could not be sent. Tell the person directly.",
      skipped: cancelled ? "The request was cancelled" : decided && (r.hasEmail ? "No record of this email" : "No email address on file"),
      detail: r.decisionEmail?.sent ? "Cc the directors" : null,
    },
    ...(r.paidAt ? [{ name: "Payment received", done: r.paidAt, detail: "Confirmed by the person" }] : []),
  ]);
  // A failed approval email does not stop a director from deciding: the request is still open.
  const waiting = steps.findIndex((s) => s.name === "A director decides");
  if (!closed && steps[waiting].status === "waiting") steps[waiting] = { ...steps[waiting], status: "processing" };
  return buildExecution({
    id: `request:${r.id}`, title: r.name, subtitle: `${r.what} · ${STATUS_WORD[r.status]}`, trigger: "Request submitted", kind: "item",
    startedAt: r.createdAt, finishedAt: r.paidAt ?? r.decisionEmail?.at ?? r.decidedAt, steps, href: r.href, hrefLabel: "Open the request", now,
  });
}

/** These workflows start when a request comes in, not on a schedule: stopped only if the last approval email failed. */
export function requestFlowStatus(lastRequestAt: Date | null, lastEmail: EmailRecord | null): FlowStatus {
  const lastRunAt = lastRequestAt?.toISOString() ?? null;
  if (lastEmail && !lastEmail.sent) {
    return { state: "stopped", detail: `The last approval email to the directors could not be sent (${prettyDay(sgtDayKey(lastEmail.at))}). Requests are still in the HRMS and the apps.`, lastRunAt };
  }
  return { state: "active", detail: "Starts when a request is submitted.", lastRunAt };
}
