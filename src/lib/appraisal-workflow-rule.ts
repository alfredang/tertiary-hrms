/**
 * Executions of the Annual Appraisal workflow (Alfred, 26 Dec 2026). Pure; the loader is workflow-executions.ts.
 * One item per person, from the form to the emailed PDF, plus the mornings on which something was sent or failed.
 * No scores are shown.
 */
import { prettyDay, sgtDayKey } from "./probation";
import { buildExecution, runDetails, runHung, runTrigger, settleSteps, startFact, strings, type RunRow, type WorkflowExecution } from "./workflow-execution-rule";

export interface AppraisalItem {
  id: string;
  name: string;
  manager: string;
  title: string;
  launchedAt: Date | null;
  formSentAt: Date | null;
  /** When the form is due to go out, for one held back when the year was started. */
  heldUntil?: Date | null;
  managerSignedAt: Date | null;
  staffSignedAt: Date | null;
  completedAt: Date | null;
  pdfEmailedAt: Date | null;
  dates: { scoreDue: string; staffDue: string; closeDue: string };
  closed: boolean;
  /** The last email of each kind, from the audit log. */
  reviewEmail: { sent: boolean; at: Date } | null;
  pdfFailed: boolean;
}

export function appraisalItem(a: AppraisalItem, now: Date = new Date()): WorkflowExecution {
  const today = sgtDayKey(now);
  const due = (day: string, done: Date | null) => (done ? null : `${today > day ? "Was due" : "Due"} ${prettyDay(day)}`);
  const stopped = a.closed && !a.completedAt && "The year was closed first";
  // An email from before the form was taken back is not this round's.
  const told = a.reviewEmail && a.managerSignedAt && a.reviewEmail.at >= a.managerSignedAt ? a.reviewEmail : null;
  const steps = settleSteps([
    { name: "Form to the appraiser", done: a.formSentAt, skipped: (a.managerSignedAt && "Scored without the email") || stopped, detail: a.formSentAt ? `Emailed to ${a.manager}` : a.heldUntil && a.heldUntil > now ? `Sent on ${prettyDay(sgtDayKey(a.heldUntil))}` : "The next 08:30 run sends it" },
    { name: "Score and sign", done: a.managerSignedAt, skipped: stopped, detail: due(a.dates.scoreDue, a.managerSignedAt) },
    {
      name: "Email to the staff member", done: told?.sent && told.at, detail: told?.sent ? "Cc the directors" : null,
      failed: told && !told.sent && !a.staffSignedAt && "Could not be sent. They have a notice in the HRMS; tell them directly as well.", skipped: (a.staffSignedAt && "Not sent; they signed from the HRMS notice") || stopped,
    },
    { name: "Review and sign", done: a.staffSignedAt, skipped: stopped, detail: due(a.dates.staffDue, a.staffSignedAt) },
    { name: "Sign off", done: a.completedAt, skipped: stopped, detail: due(a.dates.closeDue, a.completedAt) },
    { name: "PDF to the staff member", done: a.pdfEmailedAt, failed: !!a.completedAt && !a.pdfEmailedAt && a.pdfFailed && "Could not be sent. The next 08:30 run tries again, or use Send PDF again on the appraisal.", skipped: stopped, detail: a.pdfEmailedAt ? `Cc ${a.manager}` : null },
  ]);
  return buildExecution({
    id: `appraisal:${a.id}`, title: a.name, subtitle: `${a.title} · Appraised by ${a.manager}`, trigger: "Forms sent", kind: "item",
    startedAt: a.launchedAt, finishedAt: a.pdfEmailedAt ?? a.completedAt, steps, href: `/appraisals/${a.id}`, hrefLabel: "Open the appraisal", now,
  });
}

/** One 08:30 run; null when it had nothing to do for appraisals. */
export function appraisalRun(r: RunRow, now: Date = new Date()): WorkflowExecution | null {
  const d = runDetails(r);
  const [forms, pdfs, reminded, failed] = [strings(d.appraisalFormsSent), strings(d.appraisalPdfs), strings(d.appraisalReminded), strings(d.appraisalFailed)];
  const error = typeof d.appraisalError === "string" ? d.appraisalError : null;
  if (!forms.length && !pdfs.length && !reminded.length && !failed.length && !error) return null;
  if (r.status === "RUNNING" && !runHung(r, now)) return null;
  const said = [forms.length && `Forms to ${forms.join(", ")}`, pdfs.length && `PDF to ${pdfs.join(", ")}`, reminded.length && `Reminders to ${reminded.join(", ")}`].filter(Boolean).join("; ");
  const steps = settleSteps([
    startFact(r, now),
    { name: "Find what is due", done: !error, failed: error },
    { name: "Send the emails", done: !!said, detail: said || null, failed: failed.length > 0 && `Not sent: ${failed.join(", ")}. The next 08:30 run tries again.${said ? ` Sent: ${said}.` : ""}` },
  ]);
  return buildExecution({
    id: `run:${r.id}`, title: d.appraisalStarted ? `${d.appraisalStarted} appraisal started` : forms.length ? "Forms sent" : reminded.length ? "Reminders" : pdfs.length ? "PDF sent" : "Emails not sent",
    trigger: runTrigger(r), kind: "run", startedAt: r.startedAt, finishedAt: r.finishedAt, steps, now,
  });
}
