/**
 * The flow chart of each Agentic Workflow (Workflow tab), in the ai-lms-tms style: steps down the middle,
 * diamonds for decisions, the other answer in a card on the right. Pure data; drawn by WorkflowFlowChart.
 * Change a step here when the job itself changes (src/lib/probation-store.ts, payroll-month-end.ts,
 * the monthly payslip email module, the leave, time-off, payback and expense routes, src/app/api/cron/*).
 * A "timer" step needs a row in src/lib/workflow-schedules.ts, with the same time.
 */
import { workflowTitle, type WorkflowId } from "./workflow-list";

export type FlowSystem = "HRMS" | "Schedule" | "Email" | "Director" | "Appraiser" | "Staff" | "Drive" | "QuickBooks" | "Woods Square";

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

/** The steps every request shares: a director is asked, and nothing is confirmed until one approves. */
const askDirectors = (attached: string): FlowNode[] => [
  { kind: "process", system: "Email", title: "Ask the directors to approve", lines: [
    "To tansc@, Cc angch@, with Approve and Decline buttons",
    attached,
    "Also a notice in the HRMS and on their phones",
  ] },
  { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Marked Failed on the Execution tab", issue: true, lines: ["The request still waits in the HRMS and the app, where a director can decide it"] } },
  { kind: "decision", system: "Director", title: "Decided within 14 days?", side: { label: "No", title: "It keeps waiting", lines: ["The email buttons stop working after 14 days", "A director can still decide in the HRMS or the app"] } },
];

const tellPerson = (kept: string): FlowNode[] => [
  { kind: "process", system: "Email", title: "Tell the person", lines: ["Decision email with their summary for the year, Cc the directors", "Also a notice in the HRMS and on their phone"] },
  { kind: "end", system: "HRMS", title: "Done", lines: [kept] },
];

const CHARTS: Record<WorkflowId, Omit<WorkflowInfo, "id" | "title">> = {
  "probation-confirmation": {
    summary: "Ask the directors to confirm or end each probation, and tell the staff member.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member starts on probation", lines: [
        "3 months from the start date (Settings → Leave Policy)",
        "Staff only: never interns or the directors",
        "Leave and MC are unpaid until they are confirmed",
      ] },
      { kind: "timer", system: "Schedule", title: "7 days before the probation ends", lines: [
        "At 08:30 (Singapore)",
        "Nothing is sent before that day",
      ] },
      { kind: "process", system: "Email", title: "Ask the directors to review", lines: [
        "To tansc@, Cc angch@, with Approve and Reject buttons",
        "Also a notice in the HRMS and on their phones",
      ] },
      { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Tried again the next morning", issue: true, lines: ["Marked Failed on the Execution tab, with the name"] } },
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
    summary: "Email each person their payslip, from the payroll that tallies with the month's CPF statement.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "Payroll is done for the month", lines: ["CPF Submission → Month-End Payroll → Monthly Payslip", "The payslip is the payroll figures, nothing is worked out again"] },
      { kind: "timer", system: "Schedule", title: "Email the payslips", lines: ["08:30 (Singapore) each day from the 3rd to the 7th", "Active staff and interns; people who have left are not emailed"] },
      { kind: "decision", system: "HRMS", title: "Already emailed?", side: { label: "Yes", title: "Left out", lines: ["Each payslip is emailed once", "An admin can resend one from the Execution tab"] } },
      { kind: "decision", system: "HRMS", title: "Payroll tallies with CPF?", side: { label: "No", title: "Held: not emailed", issue: true, lines: [
        "For example the December payslip against the December CPF statement",
        "Also held when the month has no CPF statement yet",
        "Checked again each morning; on the 7th the directors are told who is still held",
        "Interns have no CPF, so theirs are not held",
      ] } },
      { kind: "process", system: "HRMS", title: "Build the PDF and the month summary", lines: [
        "The NRIC on the payslip is masked",
        "Annual Leave, No Pay Leave, MC and Time Off taken in the month, Payback and Clock In days",
        "Annual Leave and MC balances, prorated to the end of that month",
        "Then gross and take-home pay",
      ] },
      { kind: "process", system: "Email", title: "Email the person", lines: ["Payslip attached, Bcc tansc@ and angch@"] },
      { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Tried again the next morning, up to the 7th", issue: true, lines: ["After the 7th it is marked Failed: send it from the Execution tab"] } },
      { kind: "end", system: "HRMS", title: "Done", lines: ["The date sent is kept on the payslip", "Payslips are also in the HRMS (Payroll) and the apps"] },
    ],
  },
  "leave-application": {
    summary: "Send each leave request to the directors. The leave is confirmed only when a director approves it.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member or intern applies for leave", lines: ["In the HRMS or the app", "Annual, No Pay, Compassionate and Off In Lieu; an MC has its own workflow"] },
      { kind: "decision", system: "HRMS", title: "Within the leave rules?", side: { label: "No", title: "Not accepted, with the reason", issue: true, lines: [
        "Annual leave only up to the balance earned so far",
        "No Pay Leave up to 14 days a year",
        "No overlap with another request",
      ] } },
      { kind: "decision", system: "HRMS", title: "On probation?", side: { label: "Yes", title: "Filed as No Pay Leave", lines: ["Off In Lieu stays as it is", "Then it goes to the directors in the same way"] } },
      { kind: "process", system: "HRMS", title: "Request saved as Pending", lines: ["The days are held, not taken yet"] },
      ...askDirectors("Any supporting document is attached"),
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected", issue: true, lines: ["The days held go back to the balance", "The person is emailed the decision, Cc the directors"] } },
      { kind: "process", system: "HRMS", title: "Leave confirmed", lines: ["The balance is checked again, then the days are taken from it", "The leave is shown on the calendar"] },
      ...tellPerson("No Pay Leave is deducted from that month's pay"),
    ],
  },
  "mc-application": {
    summary: "Send each MC to the directors. The MC is confirmed only when a director approves it.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member or intern submits an MC", lines: ["In the HRMS or the app, with the medical certificate"] },
      { kind: "decision", system: "HRMS", title: "Within the leave rules?", side: { label: "No", title: "Not accepted, with the reason", issue: true, lines: ["Paid MC only up to the balance earned so far", "No Pay MC counts towards the 14 days of No Pay Leave a year"] } },
      { kind: "decision", system: "HRMS", title: "Entitled to paid MC?", side: { label: "No", title: "Filed as No Pay MC", lines: ["Interns, and staff on probation", "Then it goes to the directors in the same way"] } },
      { kind: "process", system: "HRMS", title: "Request saved as Pending", lines: ["The certificate is copied to the person's Drive folder", "The days are held, not taken yet"] },
      ...askDirectors("The medical certificate is attached"),
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected", issue: true, lines: ["The days held go back to the balance", "The person is emailed the decision, Cc the directors"] } },
      { kind: "process", system: "HRMS", title: "MC confirmed", lines: ["The days are recorded and shown on the calendar"] },
      ...tellPerson("No Pay MC is deducted from that month's pay; paid MC is not"),
    ],
  },
  payback: {
    summary: "An intern works an off day to pay back No Pay Leave or MC. It counts only when a director approves it.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "An intern asks for a payback", lines: ["Chooses the No Pay Leave or MC day, and the off day worked instead", "Interns only; staff who work a public holiday get Off In Lieu"] },
      { kind: "decision", system: "HRMS", title: "Within the payback rules?", side: { label: "No", title: "Not accepted, with the reason", issue: true, lines: [
        "The day worked must be an off day or a public holiday, in the same year",
        "Each day can be paid back only once",
      ] } },
      { kind: "process", system: "HRMS", title: "Request saved as Pending", lines: ["Nothing changes in the pay or the balance yet"] },
      ...askDirectors("Shows the day worked and the No Pay Leave balance after it"),
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected", issue: true, lines: ["The pay and the balance stay the same", "The intern is emailed the decision, Cc the directors"] } },
      { kind: "process", system: "HRMS", title: "Payback confirmed", lines: ["The day is added back to the pay of the month it was worked", "A No Pay Leave day also goes back to the balance"] },
      ...tellPerson("The payslip shows the payback on its own line"),
    ],
  },
  "expense-claim": {
    summary: "Send each expense claim to the directors. It is paid only after a director approves it.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member or intern submits a claim", lines: ["In the HRMS, or in the app with a photo of the receipt"] },
      { kind: "decision", system: "HRMS", title: "Within the claim rules?", side: { label: "No", title: "Not accepted, with the reason", issue: true, lines: ["The amount must be within the category's limit", "The expense date cannot be in the future"] } },
      { kind: "process", system: "HRMS", title: "Claim saved as Pending", lines: ["The receipt is copied to the person's Drive folder"] },
      ...askDirectors("The receipt is attached"),
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected", issue: true, lines: ["The claim is closed", "The person is emailed the decision, Cc the directors"] } },
      { kind: "process", system: "HRMS", title: "Claim approved for payment" },
      ...tellPerson("After payment, the person confirms it in the HRMS and the claim shows as Paid"),
    ],
  },
  "time-off": {
    summary: "Send each time off request to the directors. It is confirmed only when a director approves it.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A staff member or intern asks for time off", lines: ["Some hours on one day, in the HRMS or the app", "Or a full Off Day"] },
      { kind: "decision", system: "HRMS", title: "Within the time off rules?", side: { label: "No", title: "Not accepted, with the reason", issue: true, lines: [
        "No overlap with another time off request that day",
        "An Off Day must be on one of the person's workdays",
      ] } },
      { kind: "process", system: "HRMS", title: "Request saved as Pending" },
      ...askDirectors("Shows the date, the time and the reason"),
      { kind: "decision", system: "Director", title: "Approved?", side: { label: "No", title: "Rejected", issue: true, lines: ["The person is emailed the decision, Cc the directors"] } },
      { kind: "process", system: "HRMS", title: "Time off confirmed", lines: ["It is shown on the calendar", "No clock-in is expected on an approved Off Day"] },
      ...tellPerson("The hours count in the person's time off total"),
    ],
  },
  "internship-end": {
    summary: "Close an intern's account the day after the internship ends.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Daily internship check", lines: ["Every night at 00:30 (Singapore)"] },
      { kind: "decision", system: "HRMS", title: "Turned on in Settings?", side: { label: "No", title: "Nothing is closed", lines: ["Settings → Cron Jobs → Auto-deactivate expired interns"] } },
      { kind: "decision", system: "HRMS", title: "Last day passed?", side: { label: "No", title: "The account stays open", lines: ["Interns keep access through their last day"] } },
      { kind: "process", system: "HRMS", title: "Status changes to Inactive", lines: ["They can no longer sign in, on the web or in the apps"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["The records stay in the HRMS", "The last month is still paid by Month-End Payroll"] },
    ],
  },
  "annual-appraisal": {
    summary: "Send each appraiser the forms to score, get both signatures, and email the staff member the signed PDF.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "First week of January", lines: [
        "08:30 (Singapore) on the first working day after New Year, and made up until the 7th if a morning is missed",
        "Last year's appraisal starts by itself, or the one a director prepared under People → Appraisals",
        "All staff; never interns or the directors",
      ] },
      { kind: "process", system: "HRMS", title: "Make each person's rubric", lines: ["One line for each of their job responsibilities, then attitude and initiatives", "Last year's goals are added to the form"] },
      { kind: "process", system: "Email", title: "Send the forms to the appraisers", lines: ["Dr Alfred Ang: Deepa, Danny, Jyoti, Marcus and Ang See Siang", "Tan Soik Ching: everyone else", "One email each, with a link to every form, and a notice in the HRMS"] },
      { kind: "decision", system: "Email", title: "Email sent?", side: { label: "No", title: "Tried again the next morning", issue: true, lines: ["Marked Failed on the Execution tab"] } },
      { kind: "process", system: "Appraiser", title: "Score and sign", lines: ["Each item from 1 to 10; the HRMS works out the overall score", "Feedback on attitude, initiatives, what to improve, and goals for next year", "Sign on the page, or scan the QR code and sign on a phone"] },
      { kind: "process", system: "Staff", title: "Review and sign", lines: ["They are emailed that it is ready, Cc the directors", "They read the scores, add their own feedback, and sign in the same way"] },
      { kind: "timer", system: "Schedule", title: "Reminders", lines: ["Every day at 08:30 (Singapore)", "To whoever it is waiting for: from 3 days before the due date, then every 7 days"] },
      { kind: "decision", system: "Appraiser", title: "Ready to sign off?", side: { label: "No", title: "Taken back to score again", lines: ["Both signatures are cleared", "The staff member is told, and reviews and signs it again"] } },
      { kind: "process", system: "Email", title: "Email the signed PDF", lines: ["To the staff member, Cc the appraiser", "The directors' own notes and recommendations are never in it"] },
      { kind: "decision", system: "Email", title: "PDF sent?", side: { label: "No", title: "Tried again each morning for 14 days", issue: true, lines: ["Or use Send PDF again on the appraisal"] } },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Kept under My Appraisal and on the person's page, and noted in their Staff History", "No salary changes by itself: that stays on the Compensation card"] },
    ],
  },
  "annual-leave-reset": {
    summary: "Start each person's annual leave for the new year and carry unused days forward for one year.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "January reset", lines: ["Every day in January at 08:30 (Singapore)", "Repeated, so a December request approved late is still counted"] },
      { kind: "decision", system: "HRMS", title: "Whole-internship leave?", side: { label: "Yes", title: "Left as it is", lines: ["Interns with one leave pool for the whole internship have no January reset"] } },
      { kind: "process", system: "HRMS", title: "Work out last year's unused days", lines: ["Days earned less days taken or pending", "Days carried in the year before are used first, then lapse"] },
      { kind: "process", system: "HRMS", title: "Start the new year", lines: ["The new year starts at 0 and is earned month by month", "Unused days are carried forward for one year only"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Everyone sees the new balance on their Leave page"] },
    ],
  },
  "cpf-submission": {
    summary: "Read the month's CPF statement and make the staff payslips from the figures filed.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "An admin uploads the CPF EZPay statement", lines: ["Payroll → CPF Submission, as a PDF", "Any other file is refused on the screen"] },
      { kind: "decision", system: "HRMS", title: "Statement read?", side: { label: "No", title: "Stopped: no payslip is changed", issue: true, lines: ["The rows must add up to the statement's own totals", "Marked Failed on the Execution tab, with the reason"] } },
      { kind: "decision", system: "Drive", title: "Filed in the CPF folder?", side: { label: "No", title: "Stopped: no payslip is changed", issue: true, lines: ["The statement must be on record first", "Upload it again"] } },
      { kind: "decision", system: "HRMS", title: "Everyone matched?", side: { label: "No", title: "Named on the screen and on the Execution tab", issue: true, lines: ["Matched by NRIC first, then by name", "No payslip is made for someone not matched; the others go on"] } },
      { kind: "process", system: "HRMS", title: "Make the staff payslips", lines: ["Wages and CPF exactly as filed", "They replace payslips made from base salary for that month"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Next: Month-End Payroll tallies the payslips with this statement and pays the interns", "Then Monthly Payslip emails them"] },
    ],
  },
  "month-end-payroll": {
    summary: "Make the month's payroll from the CPF statement, and tally every staff payslip with it.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "The month ends", lines: ["CPF Submission → Month-End Payroll → Monthly Payslip"] },
      { kind: "timer", system: "Schedule", title: "Make the payslips", lines: ["08:30 (Singapore) on the 1st, 2nd and 3rd", "Or Auto-Generate on Process Payroll, by an admin"] },
      { kind: "decision", system: "HRMS", title: "CPF statement uploaded?", side: { label: "No", title: "Staff are paid from base salary", lines: ["Part months are prorated, CPF is worked out by age", "Uploading the statement later replaces these payslips", "They are not emailed until then"] } },
      { kind: "process", system: "HRMS", title: "Staff payslips stay as filed with CPF", lines: ["Made by CPF Submission; never changed here"] },
      { kind: "process", system: "HRMS", title: "Interns are paid from their monthly allowance", lines: ["Less No Pay Leave and MC, plus paybacks; no CPF"] },
      { kind: "decision", system: "HRMS", title: "Everyone paid?", side: { label: "No", title: "Named in the email to the directors", issue: true, lines: ["For example no base salary set, or staff not on the CPF statement"] } },
      { kind: "decision", system: "HRMS", title: "Payroll tallies with CPF?", side: { label: "No", title: "Named in the email to the directors", issue: true, lines: [
        "That payslip is not emailed until it tallies",
        "The figures side by side: Payroll → Process Payroll",
        "Upload the right statement again to make the payslips from it",
      ] } },
      { kind: "process", system: "HRMS", title: "Payroll tallied", lines: ["Gross, employee CPF, employer CPF and take-home are the same as the month's CPF statement", "Interns have no CPF, so they are left out"] },
      { kind: "process", system: "Email", title: "Tell the directors", lines: ["Payroll summary to tansc@, Cc angch@, when something was made or needs attention"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Monthly Payslip emails the tallied payslips from the 3rd"] },
    ],
  },
  "bank-statement-import": {
    summary: "Save the transactions of each bank statement, without duplicates.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "start", system: "HRMS", title: "A bank statement is uploaded", lines: ["Accounting, by an admin or an accountant", "The Excel file exported from DBS"] },
      { kind: "decision", system: "HRMS", title: "Transactions read?", side: { label: "No", title: "Stopped: nothing is saved", issue: true, lines: ["Only .xlsx and .xls are accepted", "Marked Failed on the Execution tab, with the reason"] } },
      { kind: "decision", system: "Drive", title: "Copied to Drive?", side: { label: "No", title: "Marked Failed, and the import goes on", issue: true, lines: ["The transactions are still saved", "The file is missing from Bank Statements: add it to the Drive folder"] } },
      { kind: "decision", system: "HRMS", title: "Already in the HRMS?", side: { label: "Yes", title: "Left out", lines: ["Same date, amount, direction and description"] } },
      { kind: "process", system: "HRMS", title: "Save the new transactions", lines: ["Counted again after saving, to be sure none is missing"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Shown in Expense Tracking and Income Tracking", "Bank Reconciliation uses them next"] },
    ],
  },
  "bank-reconciliation": {
    summary: "Compare the bank statements with QuickBooks and list what does not match.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Weekly reconciliation", lines: ["Every Monday at 08:00 (Singapore)", "Or by hand on Accounting → Bank Reconciliation"] },
      { kind: "process", system: "HRMS", title: "Choose the period", lines: ["From the 1st of the latest month with imported transactions to the last one"] },
      { kind: "decision", system: "QuickBooks", title: "QuickBooks read?", side: { label: "No", title: "Marked Failed", issue: true, lines: ["The directors are emailed the reason"] } },
      { kind: "process", system: "HRMS", title: "Match each bank line", lines: ["By amount, direction and date, up to 3 days apart", "QuickBooks is only read, never changed"] },
      { kind: "decision", system: "HRMS", title: "Everything matched?", side: { label: "No", title: "Listed for review", lines: ["Only in the bank, only in QuickBooks, or a different amount", "Reviewed on the Bank Reconciliation page"] } },
      { kind: "process", system: "Email", title: "Email the directors", lines: ["Match rate and differences, to tansc@, Cc angch@", "The accountants get a notice in the HRMS and on their phones"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Each reconciliation is kept on the Bank Reconciliation page"] },
    ],
  },
  "quickbooks-check": {
    summary: "Test that the HRMS can still read QuickBooks, which the bank reconciliation needs, and send the accountants their to-do list. Nothing in QuickBooks is changed.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Weekly QuickBooks check", lines: ["Mondays at 07:00 (Singapore), before the bank reconciliation"] },
      { kind: "process", system: "QuickBooks", title: "Test the connection", lines: ["The HRMS signs in and reads the company name, nothing more"] },
      { kind: "decision", system: "QuickBooks", title: "Did QuickBooks answer?", side: { label: "No", title: "The directors are emailed", issue: true, lines: ["The bank reconciliation cannot run until it is fixed", "Reconnect in Settings → Credentials → QuickBooks"] } },
      { kind: "process", system: "HRMS", title: "Count the accountants' open work", lines: ["Reconciliation lines to review", "Bank expenses not yet in QuickBooks", "Expense claims to pay or waiting for approval"] },
      { kind: "decision", system: "HRMS", title: "Anything to clear?", side: { label: "No", title: "Nothing is sent", lines: ["Checked again next Monday"] } },
      { kind: "process", system: "HRMS", title: "Send the accountants the to-do list", lines: ["In the HRMS and on their phones, no email"] },
      { kind: "end", system: "HRMS", title: "Done" },
    ],
  },
  "clock-in-out": {
    summary: "Email anyone who forgot to clock in or out, and send the directors a summary.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Evening check", lines: ["Every day at 21:00 (Singapore)", "Interns and accountants, who must clock in and out"] },
      { kind: "decision", system: "HRMS", title: "Expected to work today?", side: { label: "No", title: "No reminder", lines: ["Leave, off days and public holidays", "A clock-in without a clock-out is still checked"] } },
      { kind: "decision", system: "HRMS", title: "Clock-in or clock-out missing?", side: { label: "No", title: "Nothing is sent", lines: ["Checked again the next evening"] } },
      { kind: "process", system: "Email", title: "Email the person", lines: ["With a link to clock out or add the missing time, Cc the directors", "Also a notice in the HRMS and on their phone"] },
      { kind: "timer", system: "Schedule", title: "Morning summary", lines: ["Every day at 08:30 (Singapore), for the last 7 days"] },
      { kind: "decision", system: "HRMS", title: "Still missing?", side: { label: "No", title: "Nothing is sent", lines: ["A time added by the person clears it"] } },
      { kind: "process", system: "Email", title: "Email the directors", lines: ["Who, which day and what is missing, to tansc@, Cc angch@"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Everything missing is also on the Timesheet page"] },
    ],
  },
  "hr-compliance": {
    summary: "Check everyone's leave, MC and attendance each week and email the directors what needs attention.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Weekly check", lines: ["Every Monday at 08:30 (Singapore)", "All active staff and interns"] },
      { kind: "process", system: "HRMS", title: "Check the leave", lines: ["No Pay Leave near or over 14 days a year", "Annual leave or MC above the balance earned"] },
      { kind: "process", system: "HRMS", title: "Check the patterns", lines: ["MC often on Mondays or Fridays, or many single days", "Interns who often forget to clock in or out"] },
      { kind: "decision", system: "HRMS", title: "Anything found?", side: { label: "No", title: "The email says no issues this week", lines: ["Checked again next Monday"] } },
      { kind: "process", system: "Email", title: "Email the directors", lines: ["Each finding, marked high, medium or low, to tansc@, Cc angch@"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["Nothing is changed: the directors decide what to do"] },
    ],
  },
  "morning-notices": {
    summary: "Tell the directors each morning about birthdays and who is on MC or leave.",
    updated: "25 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Morning check", lines: ["Every day at 08:30 (Singapore)"] },
      { kind: "decision", system: "HRMS", title: "A birthday today?", side: { label: "No", title: "No birthday notice", lines: ["Active staff and interns; the age is never shown"] } },
      { kind: "process", system: "HRMS", title: "Birthday notice", lines: ["One for each person"] },
      { kind: "decision", system: "HRMS", title: "Anyone on MC or leave?", side: { label: "No", title: "No away notice", lines: ["Nothing is sent on weekends and public holidays"] } },
      { kind: "process", system: "HRMS", title: "Away today notice", lines: ["Names and the kind of leave, MC first"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["In the HRMS and on the directors' phones, without sound and without email"] },
    ],
  },
  "woods-square-invite": {
    summary: "Send everyone on the invite list their Woods Square building access for the next month.",
    updated: "26 Dec 2026",
    flow: [
      { kind: "timer", system: "Schedule", title: "Once a month", lines: ["On the 15th at 12:00 (Singapore)", "The invites are for the whole of the next month"] },
      { kind: "decision", system: "HRMS", title: "Turned on, and not in test mode?", side: { label: "No", title: "Nothing goes out to everyone", lines: ["Test mode sends to the chosen test people only", "Both are set in Woods Square Invite → Manage"] } },
      { kind: "process", system: "HRMS", title: "List who needs access", lines: ["Everyone on the Woods Square invite list", "People who left, or have no email address, are left out"] },
      { kind: "decision", system: "HRMS", title: "Any days not covered yet?", side: { label: "No", title: "Not sent again", lines: ["They already have invites for the whole month"] } },
      { kind: "process", system: "Woods Square", title: "Make the invites", lines: ["Only for the days still missing", "In periods of up to 7 days, 8:00 AM to 11:00 PM"] },
      { kind: "decision", system: "Woods Square", title: "All invites made?", side: { label: "No", title: "Tried again after 30 minutes", issue: true, lines: ["Until it works or the month ends", "The admins get a notice in the HRMS, once a day at most", "Marked Failed on the Execution tab, with the names"] } },
      { kind: "process", system: "Email", title: "Tell each person", lines: ["Woods Square emails the PIN for each period", "Also a notice in the HRMS"] },
      { kind: "end", system: "HRMS", title: "Done", lines: ["An admin can also send at any time from Woods Square Invite, for example when someone asks for access"] },
    ],
  },
};

export const WORKFLOWS = Object.fromEntries(
  (Object.keys(CHARTS) as WorkflowId[]).map((id) => [id, { id, title: workflowTitle(id), ...CHARTS[id] }]),
) as Record<WorkflowId, WorkflowInfo>;
