/**
 * Every Agentic Workflow and the category it sits under (Alfred, 25 Dec 2026). One list: the sidebar, the
 * pages and the Execution API all read it. The ids are the page addresses, /workflows/<id>. Charts:
 * src/lib/workflow-flows.ts; history: src/lib/workflow-executions.ts. Small on purpose: the sidebar loads it
 * on every page.
 */

/** Requests that need a director's approval (rules: src/lib/request-workflow-rule.ts). */
export const REQUEST_WORKFLOW_IDS = ["leave-application", "mc-application", "time-off", "payback", "expense-claim"] as const;
export type RequestWorkflowId = (typeof REQUEST_WORKFLOW_IDS)[number];
export const isRequestWorkflowId = (v: unknown): v is RequestWorkflowId => REQUEST_WORKFLOW_IDS.includes(v as RequestWorkflowId);

export const WORKFLOW_IDS = [
  "probation-confirmation", "internship-end",
  "annual-appraisal",
  ...REQUEST_WORKFLOW_IDS, "annual-leave-reset",
  "month-end-payroll", "cpf-submission", "monthly-payslip",
  "bank-statement-import", "bank-reconciliation", "quickbooks-check",
  "clock-in-out", "hr-compliance", "morning-notices",
  "woods-square-invite",
] as const;
export type WorkflowId = (typeof WORKFLOW_IDS)[number];
export const isWorkflowId = (v: unknown): v is WorkflowId => WORKFLOW_IDS.includes(v as WorkflowId);

export interface WorkflowCategory {
  id: string;
  label: string;
  items: { id: WorkflowId; title: string }[];
}

export const WORKFLOW_CATEGORIES: WorkflowCategory[] = [
  {
    id: "onboarding", label: "Onboarding", items: [
      { id: "probation-confirmation", title: "Probation Confirmation" },
      { id: "internship-end", title: "Internship End" },
    ],
  },
  {
    id: "performance", label: "Performance", items: [
      { id: "annual-appraisal", title: "Annual Appraisal" },
    ],
  },
  {
    id: "applications", label: "Applications", items: [
      { id: "leave-application", title: "Leave Application" },
      { id: "mc-application", title: "MC Application" },
      { id: "time-off", title: "Time Off" },
      { id: "payback", title: "Payback" },
      { id: "expense-claim", title: "Expense Claim" },
      { id: "annual-leave-reset", title: "Annual Leave Reset" },
    ],
  },
  {
    id: "payroll", label: "Payroll", items: [
      { id: "cpf-submission", title: "CPF Submission" },
      { id: "month-end-payroll", title: "Month-End Payroll" },
      { id: "monthly-payslip", title: "Monthly Payslip" },
    ],
  },
  {
    id: "finance", label: "Finance", items: [
      { id: "bank-statement-import", title: "Bank Statement Import" },
      { id: "bank-reconciliation", title: "Bank Reconciliation" },
      { id: "quickbooks-check", title: "QuickBooks Check" },
    ],
  },
  {
    // Emails and notices the HRMS sends by itself (Alfred, 25 Dec 2026).
    id: "alerts", label: "Alerts", items: [
      { id: "clock-in-out", title: "Missed Clock In/Out" },
      { id: "hr-compliance", title: "HR Compliance Check" },
      { id: "morning-notices", title: "Birthdays and Away Today" },
    ],
  },
  {
    id: "building-access", label: "Building Access", items: [
      { id: "woods-square-invite", title: "Woods Square Invite" },
    ],
  },
];

export const workflowTitle = (id: WorkflowId): string =>
  WORKFLOW_CATEGORIES.flatMap((c) => c.items).find((i) => i.id === id)?.title ?? id;
export const workflowCategory = (id: WorkflowId): string =>
  WORKFLOW_CATEGORIES.find((c) => c.items.some((i) => i.id === id))?.label ?? "";
