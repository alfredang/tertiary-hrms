import type { BuiltInCronJob } from "@/lib/cron-jobs";

// HR attendance + compliance jobs. Kept apart from BUILT_IN_CRON_JOBS so other
// job lists can grow without merge conflicts; Settings → Cron Jobs shows both.
// Like the others, these are HTTP endpoints for an external scheduler (Coolify),
// called with "Authorization: Bearer <CRON_SECRET>".
export const HR_CRON_JOBS: BuiltInCronJob[] = [
  {
    id: "missed-clock-out-reminder",
    name: "Intern Missed Clock-Out Reminder",
    description:
      "Every evening, reminds each intern who clocked in but did not clock out today — or did not clock in on a scheduled workday (not on leave, not a public holiday) — by in-app notification and email, with a link to clock out or submit a missing-punch correction.",
    schedule: "Daily at 21:00 SGT",
    cron: "0 13 * * *",
    method: "GET",
    path: "/api/cron/missed-clock-out",
    status: "active",
  },
  {
    id: "missed-clock-out-rollup",
    name: "Intern Missed Punch Roll-up, Birthdays + Away Today (Admins)",
    description:
      "Every morning, sends Alfred Ang and Tan Soik Ching one summary of every intern missed clock-in/clock-out in the last 7 days that has no correction filed (in-app notification + email). Silent when there are none. The same run notifies the admins (in-app + phone push) of each active staff member's and intern's birthday that day, and of who is on MC, leave or No Pay Leave today. It also emails the directors 7 days before a probation ends (again every 7 days until decided), starts the new year's annual leave in January, makes the payslips on the 1st to 3rd and emails them on the 3rd to 7th.",
    schedule: "Daily at 08:30 SGT",
    cron: "30 0 * * *",
    method: "GET",
    path: "/api/cron/missed-clock-out?mode=rollup",
    status: "active",
  },
  {
    id: "hr-compliance",
    name: "HR Compliance Agent (Weekly)",
    description:
      "Weekly check of every active staff member and intern: No Pay Leave nearing/over the 14-day yearly cap, MC above the prorated entitlement or paid MC by interns, MC patterns (Mondays/Fridays, frequent single-day MCs), annual leave beyond entitlement, and interns with repeated missed punches. Emails and notifies Alfred Ang and Tan Soik Ching with the findings.",
    schedule: "Mondays at 08:30 SGT",
    cron: "30 0 * * 1",
    method: "GET",
    path: "/api/cron/hr-compliance",
    status: "active",
  },
  {
    id: "woods-square-invite",
    name: "Woods Square Invite",
    description:
      "On the 15th sends everyone on the Woods Square invite list their building access for the next month. A timer inside the HRMS starts it, so no outside schedule is needed; if it fails it tries again every 30 minutes until the month ends. Run Now sends only when this month's invites are due and have not gone out. Turned on and off in Woods Square Invite → Manage.",
    schedule: "15th of every month at 12:00 SGT",
    cron: "0 4 15 * *",
    method: "GET",
    path: "/api/cron/woods-square",
    status: "active",
  },
];
