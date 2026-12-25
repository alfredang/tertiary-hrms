/**
 * The timetable of the HRMS (Alfred, 25 Dec 2026: Schedules in the sidebar, "the Schedule and Agentic workflows
 * should align"). One list, used by the Schedules page, by each workflow page ("Runs: …") and by the Active /
 * Stopped status, so the three always say the same. Pure. The jobs themselves are called by Coolify
 * (src/lib/cron-jobs.ts, hr-cron-jobs.ts); workflow-schedules.test.ts fails if a time here differs from theirs,
 * or if a chart has a schedule step and no row here (or the reverse).
 */
import { sgtDayKey } from "./probation";
import { WORKFLOW_CATEGORIES, workflowTitle, type WorkflowId } from "./workflow-list";

export interface WorkflowSchedule {
  id: string;
  /** Null: it has its own page (`href`) instead of a workflow. */
  workflow: WorkflowId | null;
  title: string;
  task: string;
  /** CronJobRun.jobId; several tasks share the 08:30 roll-up. */
  jobId: string | null;
  /** Singapore time, HH:MM. */
  time: string;
  /** Said in words: "Every day", "Mondays", "1st to 3rd of the month". */
  when: string;
  /** 0 = Sunday. */
  weekday?: number;
  /** First and last day of the month. */
  days?: [number, number];
  /** 1 = January. */
  month?: number;
  /** Weekends and public holidays only. */
  offDaysOnly?: true;
  href?: string;
  /** Its category on the Schedules page when it has no workflow. */
  category?: string;
}

const ROLLUP = "missed-clock-out-rollup";
const row = (workflow: WorkflowId, r: Omit<WorkflowSchedule, "workflow" | "title" | "id"> & { id?: string }): WorkflowSchedule => ({ id: workflow, workflow, title: workflowTitle(workflow), ...r });

/** In the order of the sidebar's categories. */
export const WORKFLOW_SCHEDULES: WorkflowSchedule[] = [
  row("probation-confirmation", { task: "Email the directors about probations ending within 7 days", jobId: ROLLUP, time: "08:30", when: "Every day" }),
  row("internship-end", { task: "Close the accounts of interns whose internship ended", jobId: "deactivate-expired-interns", time: "00:30", when: "Every day" }),
  row("annual-leave-reset", { task: "Start the new year's annual leave and carry unused days forward", jobId: ROLLUP, time: "08:30", when: "Every day in January", month: 1 }),
  row("month-end-payroll", { task: "Make the payslips for the month just ended", jobId: ROLLUP, time: "08:30", when: "1st to 3rd of the month", days: [1, 3] }),
  row("monthly-payslip", { task: "Email each person their payslip", jobId: ROLLUP, time: "08:30", when: "3rd to 7th of the month", days: [3, 7] }),
  row("bank-reconciliation", { task: "Compare the bank with QuickBooks and email the differences", jobId: "weekly-bank-reconciliation", time: "08:00", when: "Mondays", weekday: 1 }),
  row("quickbooks-check", { task: "Check the QuickBooks connection; tell the accountants what to clear", jobId: "quickbooks-health", time: "07:00", when: "Every day" }),
  row("clock-in-out", { id: "clock-in-out-reminder", task: "Remind anyone who forgot to clock in or out", jobId: "missed-clock-out-reminder", time: "21:00", when: "Every day" }),
  row("clock-in-out", { id: "clock-in-out-summary", task: "Email the directors the missing clock-ins and clock-outs", jobId: ROLLUP, time: "08:30", when: "Every day" }),
  row("hr-compliance", { task: "Check leave, MC and attendance, and email the findings", jobId: "hr-compliance", time: "08:30", when: "Mondays", weekday: 1 }),
  row("off-day-hours", { task: "Remind people who work on an off day to log their hours", jobId: "timesheet-reminder", time: "17:30", when: "Weekends and public holidays", offDaysOnly: true }),
  row("morning-notices", { task: "Tell the directors about birthdays and who is away", jobId: ROLLUP, time: "08:30", when: "Every day" }),
  {
    id: "woods-square-invite", workflow: null, title: "Woods Square Invite", category: "Building Access", href: "/woods-square?tab=manage",
    task: "Send next month's building access invites", jobId: null, time: "12:00", when: "15th of the month", days: [15, 15],
  },
];

export const schedulesOf = (id: WorkflowId): WorkflowSchedule[] => WORKFLOW_SCHEDULES.filter((s) => s.workflow === id);
export const scheduleCategory = (s: WorkflowSchedule): string =>
  s.category ?? WORKFLOW_CATEGORIES.find((c) => c.items.some((i) => i.id === s.workflow))?.label ?? "";
/** "Every day at 08:30". */
export const scheduleWords = (s: Pick<WorkflowSchedule, "when" | "time">): string => `${s.when} at ${s.time}`;

/** Called once a week, so it is late only after a week; every other job is called every day. */
export const isWeekly = (s: WorkflowSchedule): boolean => s.weekday !== undefined;
/** "08:30 run", or "Monday 08:00 run". */
export const runName = (s: WorkflowSchedule): string => `${isWeekly(s) ? "Monday " : ""}${s.time} run`;

/** The next time it is due after `now`, as an ISO time. `holidays` = public holidays as YYYY-MM-DD. */
export function nextDue(s: WorkflowSchedule, now: Date = new Date(), holidays: ReadonlySet<string> = new Set()): string | null {
  const first = Date.parse(`${sgtDayKey(now)}T00:00:00Z`);
  for (let i = 0; i <= 400; i++) {
    const day = new Date(first + i * 86_400_000);
    const key = day.toISOString().slice(0, 10);
    const [weekday, date] = [day.getUTCDay(), day.getUTCDate()];
    if (s.weekday !== undefined && weekday !== s.weekday) continue;
    if (s.days && (date < s.days[0] || date > s.days[1])) continue;
    if (s.month && day.getUTCMonth() + 1 !== s.month) continue;
    if (s.offDaysOnly && weekday !== 0 && weekday !== 6 && !holidays.has(key)) continue;
    const at = new Date(`${key}T${s.time}:00+08:00`);
    if (at > now) return at.toISOString();
  }
  return null;
}
