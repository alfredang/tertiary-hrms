# Dashboard rules (admin view)

Follow the user-level skill `admin-dashboard` (~/.claude/skills/admin-dashboard/SKILL.md): neat, KPI-first, interactive.
- `/dashboard` (admin view) = 6 clickable KPI tiles (plus the trainer row for TRAINER_ADMIN holders): Total Staff, Total Full Time Staff, Total Part Time Staff, Total Probation, Total Interns, Total Approvals Pending (Alfred, 17 Dec 2026; counts from `getWorkforceSnapshot()`, probation by `staffStanding()`) (`admin-kpis.tsx`) + "Needs attention" grouped by alert
  category (`needs-attention.tsx`) + ONE chart (`leave-trend-chart.tsx`). Never list individual findings there.
- Detail lives on `/dashboard/insights` (`#alerts`, `#approvals`, `#leave`, `#interns`, `?cat=<category>`).
- Tiles and chart use the same `getMonthlyLeaveSeries()` numbers. Chart palette is validated (dataviz skill).
- KPIs follow the role (Alfred, 20 Nov 2026), branching in `dashboard/page.tsx`:
  - admin view: the six tiles above (`admin-kpis.tsx`);
  - accountant view (admin switched to it, or a real ACCOUNTANT): pending expense claims, this month's bank income and
    expenses with the year to date (`FinanceKpiRow`, loader `getFinanceKpis()` in `src/lib/dashboard-kpis.ts`), finance
    quick actions. Accountants have no leave or MC, so no leave row, no Leave pages (redirected home) and no leave tiles in the app (Alfred, 22 Nov 2026);
  - staff / intern view: the decision email's figures, from the same `loadLeaveSummary()`, in order of importance for
    pay (Alfred, 26 Nov 2026; salary = (20 − No Pay Leave − MC + Payback) × allowance ÷ 20): "AL balance
    (prorated)", "No Pay Leave balance" (14/yr, not prorated), "MC balance (prorated)" ("None" for interns), "Payback"
    (interns; staff only if they have one), "Time off" (interns, hours). Each tile's hint says how it is worked out;
    tile colour/link by label (`leaveTileStyle()` in `stats-cards.tsx`). Plus Off In Lieu (public holidays worked) when a
    balance is left. "Paid leave taken" is no longer a tile. Never compute these a second way on the dashboard;
  - staff, intern and accountant views, between the tiles and Quick Actions (Alfred, 26 Dec 2026): "My Employment"
    (Employee ID, Start Date, Employment Type, Department, Manager; `my-employment-card.tsx`), then the read-only
    Job Responsibilities card. Loader `src/lib/my-employment.ts`: manager = `managerIds`, else `managerId`.
    Apps: `employment` on `/api/mobile/summary`, `managers` and `jobResponsibilities` on `/api/mobile/profile`;
  - trainer view (View As → Trainer Admin, admins holding TRAINER_ADMIN): the trainer row only;
  - TRAINER_ADMIN holders: a second row, Total Trainers, Total ACLP Trainers, Total Non-ACLP Trainers (`TrainerKpiRow`, same counting as `/trainers`),
    under their own row. For an admin: the admin view only (plus the trainer view), not staff, intern or accountant
    (Alfred, 21 Nov 2026; same rule as the sidebar Trainers link). A holder who is not an admin keeps it.
  - Every tile row uses `kpi-tiles.tsx`; add a role's row there, not a new tile style.
- `/dashboard/analytics` (sidebar "HR Analytics", right after Dashboard, admin view; Alfred, 17 Dec 2026) (`analytics-dashboard.tsx`, loader `src/lib/analytics.ts`, shared `bar-chart.tsx`): 12 months of
  bank revenue / expenses, leave and MC per person, headcount. One filter row drives every chart and tile. Same three
  colour slots, validated on the light and dark cards. Admin gate as `/accounting`. Add new long-range charts here, not
  on `/dashboard`.
- Below that row: `workforce-breakdown.tsx` (gender / age group / ethnic group donuts, Staff default; Alfred, 20 Nov 2026).
  Helpers in `src/lib/demographics.ts`, loader `src/lib/workforce-breakdown.ts`. `Employee.ethnicGroup` is optional text.
