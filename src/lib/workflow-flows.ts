/**
 * The flow chart of each Agentic Workflow (Workflow tab), in the ai-lms-tms style: steps down the middle,
 * diamonds for decisions, the other answer in a card on the right. Pure data; drawn by WorkflowFlowChart.
 * Change a step here when the job itself changes (src/lib/probation-store.ts, payroll-month-end.ts,
 * and the monthly payslip email module).
 */
import type { WorkflowId } from "./workflow-execution-rule";

export type FlowSystem = "HRMS" | "Schedule" | "Email" | "Director";

export interface FlowNode {
  kind: "start" | "timer" | "process" | "decision" | "end";
  system: FlowSystem;
  title: string;
  lines?: string[];
  /** A decision's other answer. `issue` = something went wrong (red). */
  side?: { label: "Yes" | "No"; title: string; lines: string[]; issue?: boolean };
}

export interface WorkflowInfo {
  id: WorkflowId;
  title: string;
  summary: string;
  updated: string;
  flow: FlowNode[];
}

export const WORKFLOWS: Record<WorkflowId, WorkflowInfo> = {
  "probation-confirmation": {
    id: "probation-confirmation",
    title: "Probation Confirmation",
    summary: "Ask the directors to confirm or end each probation, and tell the staff member.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member starts on probation", lines: [
        "3 months from the start date (Settings → Leave Policy)",
        "Staff only: never interns or the directors",
        "Leave and MC are unpaid until they are confirmed",
      ] },
      { kind: "timer", system: "Schedule", title: "Daily probation check", lines: [
        "Every morning at 08:30 (Singapore)",
        "Looks for probations ending within 7 days, or already over, with no decision",
      ] },
      { kind: "decision", system: "HRMS", title: "Review due?", side: { label: "No", title: "Nothing is sent", lines: ["Checked again the next morning"] } },
      { kind: "process", system: "Email", title: "Ask the directors to review", lines: [
        "To tansc@, Cc angch@, with Approve and Reject buttons",
        "Also a notice in the HRMS and on their phones",
      ] },
      { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Tried again the next morning", issue: true, lines: ["The run is marked Failed on the Execution tab, with the name"] } },
      { kind: "decision", system: "Director", title: "Decided within 7 days?", side: { label: "No", title: "The email is sent again", lines: ["Every 7 days until a director decides", "Leave and MC stay unpaid, also after the end date"] } },
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected: status changes to Terminated", issue: true, lines: [
        "The Reject link asks to confirm first",
        "The account can no longer sign in; the end date is set to today if there is none",
        "The staff member is emailed the outcome, Cc the directors",
      ] } },
      { kind: "process", system: "HRMS", title: "Status changes to Confirmed", lines: ["Paid annual leave and paid MC apply from then on"] },
      { kind: "process", system: "Email", title: "Tell the staff member", lines: ["Outcome email, Cc the directors, and a notice in the HRMS"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["The decision, who made it and when are kept on the person's page, where it can also be made"] },
    ],
  },
  "monthly-payslip": {
    id: "monthly-payslip",
    title: "Monthly Payslip",
    summary: "Make the month's payslips, then email each person their payslip and a summary of their month.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "The month ends" },
      { kind: "timer", system: "Schedule", title: "Make the payslips", lines: ["08:30 (Singapore) on the 1st, 2nd and 3rd", "Interns are always paid from their monthly allowance"] },
      { kind: "decision", system: "HRMS", title: "CPF statement uploaded?", side: { label: "No", title: "Staff are paid from base salary", lines: ["Part months are prorated, CPF is worked out by age", "Uploading the statement later replaces these payslips"] } },
      { kind: "process", system: "HRMS", title: "Staff payslips follow the CPF statement", lines: ["Made when the statement is uploaded, with the wages and CPF as filed"] },
      { kind: "process", system: "Email", title: "Tell the directors", lines: ["Payroll summary: payslips made, staff not on the statement, and anyone who needs attention"] },
      { kind: "timer", system: "Schedule", title: "Email the payslips", lines: ["08:30 (Singapore) each day from the 3rd to the 7th", "Active staff and interns; people who have left are not emailed"] },
      { kind: "decision", system: "HRMS", title: "Already emailed?", side: { label: "Yes", title: "Left out", lines: ["Each payslip is emailed once", "An admin can resend one from the Execution tab"] } },
      { kind: "process", system: "HRMS", title: "Build the PDF and the month summary", lines: [
        "The NRIC on the payslip is masked",
        "Paid Leave, No Pay Leave, MC, Time Off, Payback and Clock In days, then gross and take-home pay",
      ] },
      { kind: "process", system: "Email", title: "Email the person", lines: ["Payslip attached, Cc tansc@ and angch@"] },
      { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Tried again the next morning, up to the 7th", issue: true, lines: ["After the 7th it is marked Failed: send it from the Execution tab"] } },
      { kind: "end", system: "HRMS", title: "Done", lines: ["The date sent is kept on the payslip", "Payslips are also in the HRMS (Payroll) and the apps"] },
    ],
  },
};
