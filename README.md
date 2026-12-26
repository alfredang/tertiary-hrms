# TIA HRMS — Tertiary Infotech Academy

[![Next.js](https://img.shields.io/badge/Next.js-14-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-38B2AC?style=flat-square&logo=tailwind-css)](https://tailwindcss.com/)
[![Prisma](https://img.shields.io/badge/Prisma-6.2-2D3748?style=flat-square&logo=prisma)](https://www.prisma.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-336791?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Coolify](https://img.shields.io/badge/Coolify-Self--Hosted-purple?style=flat-square)](https://coolify.io/)
[![License](https://img.shields.io/badge/License-Proprietary-red?style=flat-square)](LICENSE)

A comprehensive, AI-powered Human Resource Management System built for **Tertiary Infotech Academy Pte Ltd**. A Next.js web application with role-based access control, employee management, leave tracking with monthly accrual proration, payroll processing with Singapore CPF calculations, expense claims, Google OAuth, and an intelligent AI chatbot assistant.

<p align="center">
  <a href="https://hrms.tertiaryinfotech.com"><strong>Live Demo</strong></a> ·
  <a href="https://alfredang.github.io/tertiary-hrms/"><strong>Documentation</strong></a> ·
  <a href="https://github.com/alfredang/tertiary-hrms/issues"><strong>Report Bug</strong></a>
</p>

![TIA HRMS — admin dashboard (light premium-blue theme)](screenshot.png)

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│               Coolify (Self-Hosted)                  │
│  ┌───────────────────────────────────────────────┐  │
│  │           Next.js 14 (SSR + API)              │  │
│  │  ┌──────────┐ ┌──────────┐ ┌──────────────┐  │  │
│  │  │ Pages    │ │ API      │ │ Middleware    │  │  │
│  │  │ (React)  │ │ Routes   │ │ (Auth Guard) │  │  │
│  │  └──────────┘ └──────────┘ └──────────────┘  │  │
│  └───────────────────────────────────────────────┘  │
└─────────────────────┬───────────────────────────────┘
                      │
                 ┌────┴────┐
                 │   Web   │
                 │ Browser │
                 │  (PWA)  │
                 └─────────┘
```

A Next.js web application served over HTTPS, installable as a PWA on any device.

---

## What's New

- **Light theme by default** (17 Dec 2026) — everyone starts on the Light theme. Dark and System are still in My Profile → Appearance, and a choice already made there is kept.
- **Schedules and workflow categories** (25 Dec 2026) — Agentic Workflows is grouped into Onboarding (Probation Confirmation, Internship End), Applications (Leave, MC, Time Off, Payback, Expense Claim, Annual Leave Reset), Payroll (CPF Submission, Month-End Payroll, Monthly Payslip), Finance (Bank Statement Import, Bank Reconciliation, QuickBooks Check) and Alerts (Missed Clock In/Out, HR Compliance Check, Birthdays and Away Today). Every workflow has a flow chart and an Execution tab that logs each request, run or upload step by step, approval and decision emails included. **Schedules** lists every timed task with its next due time, last run and status; it shares one timetable with the workflow pages.
- **AI agent profiles** (26 Dec 2026) — each AI agent has an employee ID of its own series (Kael A0001, Jarvis A0002, Orion A0003, Tael A0004) and a profile page (People → AI Agents, or its card on the Org Chart) with its department, platform, server, responsibilities and scheduled jobs. The jobs also show on Schedules and in the sidebar. They are a dated copy kept in `src/lib/agent-profiles.ts`; agents are not `Employee` rows, so payroll, leave and headcount leave them out.
- **Annual Appraisal** (26 Dec 2026) — People → **Appraisals** (admins) and My Stuff → **My Appraisal** (staff). In the first week of January each appraiser is emailed the forms to score. The rubric is made from the person's job responsibilities, plus attitude and initiatives; every item is scored 1 to 10 and the HRMS works out the overall score. The appraiser signs, the staff member reviews, adds feedback and signs, the appraiser signs off, and the signed PDF is emailed to the staff member, Cc the appraiser. Sign on the page or scan a QR code to sign on a phone. Reminders go out until each step is done; the Annual Appraisal workflow shows the flow and history. Rules: `.claude/rules/appraisals.md`; SQL in `prisma/changes/2026-12-26-annual-appraisal.sql`.
- **Schedules in the sidebar, Woods Square Invite workflow** (26 Dec 2026) — Schedules is its own sidebar section and lists every timed task by time of day; sub-menus start folded unless they hold the current page. Woods Square Invite is a workflow (Building Access) with its flow chart, history and place on Schedules. Probation Confirmation shows only the people on probation: its review email goes out 7 days before a probation ends. The off day hours reminder is removed. All jobs run on the server, none on a Mac.
- **CPF upload checks** (26 Dec 2026) — a file that is not a CPF statement is refused on the screen and is not logged as a failed run.
- **CPF → Payroll → Payslip** (26 Dec 2026) — a month's staff payslip must tally with that month's CPF statement before it is emailed. **Month-End Payroll** compares gross, employee CPF, employer CPF and take-home (`src/lib/payroll-cpf-tally.ts`, rules in `payroll-cpf-recon.ts`) and names anything different in the directors' payroll email. **Monthly Payslip** then emails only what tallies, by the 08:30 run and by hand: a payslip that differs, or a month with no CPF statement, is held and checked again each morning, and on the 7th the directors are told who is still held. Interns have no CPF and are not held. The leave and MC balances in the email are prorated to the end of the payslip's month, so December does not show the new year's balance.
- **Agentic Workflows** (17 Dec 2026) — a new sidebar section (admins). **Probation Confirmation**: 7 days before a probation ends the directors get an email to review the staff member's performance and Approve (status Confirmed) or Reject (status Terminated), repeated weekly until decided; the staff member is emailed the outcome either way. **Monthly Payslip**: after payroll (the 3rd–7th of the month, 08:30) each staff member and intern is emailed their payslip PDF with a month summary (annual leave, No Pay Leave, MC and their balances, time off, payback, clock-in days, pay), Bcc the directors; once per payslip, with a Send / Resend page. The payslip PDF shows a masked NRIC except for an admin's own download.
  - **Workflow and Execution tabs** (25 Dec 2026): each workflow opens on an animated flow chart (steps, decisions and what happens otherwise; Pause, Restart, click a box to hold it) with an Active / Stopped status. The **Execution** tab is its history, newest first: Status (Completed / Processing / Failed), Start Time, End Time, Duration and steps, with filters and search; a row opens to its steps and the reason for any failure. It lists each 08:30 run, each person's probation or payslip, and each payslip send by hand. Status turns **Stopped** when the 08:30 run has not started for 26 hours or its last run failed. Admins only; `GET /api/workflows/executions?workflow=probation-confirmation|monthly-payslip`.
- **Admin dashboard tiles** (17 Dec 2026) — Total Staff, Total Full Time Staff, Total Part Time Staff, Total Probation, Total Interns, Total Approvals Pending; the trainer row reads Total Trainers, Total ACLP Trainers, Total Non-ACLP Trainers.
- **Organisation Chart** (17 Dec 2026) — People → **Org Chart**, for everyone: CEO, then Director, then each department (Training, Finance, Operation, Admin, Customer Support) with its people and its AI agents (platform and server). Compact cards that scroll sideways; **Download PDF** (one-page vector chart, `src/lib/org-chart-pdf.ts`) and **Share** (copy the page link, or for admins a view-only link that works without an account for 30 days, `/share/org-chart/<token>`, no photos or server names). Structure in `src/lib/org-chart.ts`; people who leave drop off automatically.
- **AI Agents** (17 Dec 2026) — People → **AI Agents** (admins): one card per AI agent (Orion, Kael, Jarvis, Tael) with department, platform and server; the same list as the org chart (`orgAgents()` in `src/lib/org-chart.ts`).
- **HR Analytics** (17 Dec 2026) — sidebar link right after Dashboard (admins) to the 12-month analytics page.
- **HRMS Drive Folder link** (17 Dec 2026) — System → Settings → **HRMS Drive Folder** opens the shared `100 HRMS` folder in Google Drive (admins).
- **Person page Login Details** (17 Dec 2026) — a compact header, and a Login Details card (sign-in email; Social Login with Google for staff, Email code, Email and Password) with Reset Password. The Staff list's Role column shows the main role and "+N", all roles on hover.
- **Person page Status and NRIC** (17 Dec 2026) — a person's Status is **Confirmed**, **Probation**, **Terminated** or **Resigned** (interns: Active). Confirmed and Probation are active accounts; Terminated and Resigned cannot sign in. Choosing Confirmed for someone on probation passes it; choosing Probation puts a confirmed person back on it. Employment Details reads Status, Job Function, Job Role, Employment Type, Employment Start Date, Employment End Date, Workdays; Personal Information shows the NRIC before the date of birth and a **Residential Address**. **Only an admin sees a full NRIC**: everyone else, the person included, sees `S****567D` on the web, in the employee and profile APIs and in the apps (`src/lib/nric.ts`).
- **Bank Statements page** (17 Dec 2026) — Finance → Accounting → **Bank Statements** (`/accounting/bank-statements`) lists every bank statement in the Drive folder, latest first, with the **start and end date** it covers, the number of transactions, the upload date, the size and a **Download** link; 30 statements a page, with page numbers. A **From / To date filter** keeps the statements whose dates overlap the range (`?from=&to=`). An **Open Drive folder** button opens the folder itself. Admins and accountants only. The dates are read from each file once and kept in the new `BankStatementFile` table (SQL in `prisma/changes/2026-12-17-bank-statement-file.sql`); downloads go through `/api/accounting/bank-statements/[fileId]`, which serves files in that folder only.
- **Job Responsibilities on the person page** (17 Dec 2026) — each person's page has a **Job Responsibilities** card listing their job functions as bullet points; an admin edits them, one per line (`Employee.jobResponsibilities`, SQL in `prisma/changes/2026-12-17-job-responsibilities.sql`, `PUT /api/employees/{id}/responsibilities`).
- **Staff list: status and columns** (17 Dec 2026) — Status is now **Confirmed**, **Probation** (or **Probation ended** while a decision is due) or **Resigned / Terminated / Inactive**; the Status filter offers Active (all current), Confirmed, Probation, Resigned / Terminated / Inactive, and Present and past. Columns run Employee ID, Name, Status, Role, **Type** (Full Time / Part Time), Email, Tel, Job Function, Start Date, then the pay columns last. The probation start and end dates are on the person's page (Probation and CCP card), not in the list.
- **Staff History** (25 Dec 2026) — a **Staff History** card on each person's page (**Intern History** for interns): pay raises, job function, employment type, department, status and probation changes, newest first, by the date they took effect. Changes saved in the HRMS are added by themselves; an admin can also add, correct or delete a record (corrections and deletions are kept in the audit log). Joining, leaving and earlier probations come from the employee record. Admins only, because it holds pay; it is a record only and never changes a salary or a payslip. Table `StaffHistory` (`prisma/changes/2026-12-25-staff-history.sql`), API `/api/employees/{id}/history`.
- **Admin notes on a person** (16 Dec 2026) — an **Admin Notes** card at the top of each person's page, for things the admins must remember for that person (for example a deduction to make in this month's pay). Add a note, mark it done, or delete it. Only the admins see the notes; the person, HR and managers do not, and the apps never receive them.
- **Probation period and CCP for staff** (16 Dec 2026) — every staff member has a probation period: **3 months from the start date** by default (admins change the default in Settings → Leave Policy and each person's own start and end date on the staff page). The directors and interns have none. **During probation there is no paid leave and no paid MC**: the leave API files every leave and MC as No Pay Leave, on the web and in the apps, so the 14-day cap and the payslip deduction apply as usual. The staff page shows the period and status in a **Probation and CCP** card, the Staff list tags people "On probation", and staff see their own on My Profile. When a probation ends the 08:30 SGT run emails the directors **Pass / Fail** links (again every 7 days until decided); they can also decide on the staff page or in the apps. Pass ends the probation; **fail terminates the staff account** (the emailed Fail link asks for one confirmation first). Staff can also be ticked as on the **Career Conversion Programme (CCP)**, a one-year period from the start date, shown as "CCP" or "CCP (over)". Rules in `src/lib/probation.ts`; SQL in `prisma/changes/2026-12-16-probation-ccp.sql`; apps read `probation` and `ccp` on `/api/mobile/profile` and `/api/mobile/employees` and use `/api/employees/{id}/probation`.
- **Intern pay formula, hard-coded** (26 Nov 2026) — every intern payslip is worked out by one function (`src/lib/intern-pay.ts`): **Take-home pay = (working days − No Pay Leave − MC + Payback) × Allowance ÷ working days, rounded down to a whole dollar** (working days = Mon–Fri in the month; e.g. 20 days, $1,000, 1 No Pay Leave, 2 MC, 1 payback → $900). No Pay Leave and MC are separate lines on the payslip (new `Payslip` columns `nplDays`, `nplDeduction`, `mcDays`, `mcDeduction`; SQL in `prisma/changes/2026-11-26-payslip-npl-mc-split.sql`), and the PDF shows each line, a "Rounded down" line and the formula worked out. Interns have no CPF, so their pay is called **Allowance**, never Gross, on the Interns list, the person page, the payroll page and the payslip. The month-end run, Auto-Generate, a salary change and the admin edit all use the formula; `intern-pay.test.ts` and the guard hook lock it.
- **Payback never inflates gross** (26 Nov 2026) — gross pay is the base pay only. A payback (off day worked to pay back No Pay Leave) is added to take-home; staff CPF is on the pay actually earned (gross − No Pay Leave + payback). `/api/mobile/payslips` adds `nplDays`, `nplDeduction`, `mcDays`, `mcDeduction` and, for interns, `payFormula`.
- **Only the admins change salary or pay** (26 Nov 2026) — the admins are exactly the two people holding Admin in `src/lib/role-policy.ts` (Alfred Ang, Tan Soik Ching). Every route that writes salary or payslips (payslip edit, Excel upload, Auto-Generate, CPF statement parse/apply, staff salary, intern allowance, employee create/edit with salary) calls `requirePayEditor()` / `callerCanEditPay()` (`src/lib/pay-edit-gate.ts`); HR, managers and accountants get 403. `pay-edit-policy.test.ts` and `.claude/hooks/hrms_guard.py` fail if a route loses the gate or a new route writes pay without it.
- **Month for pay** (26 Nov, 2 Dec 2026) — each staff member's and intern's page (web `/employees/[id]` for admins; Team → person in the apps) has a **month filter** and cards for that month, to work out the payout: **Annual Leave**, **No Pay Leave**, **No Pay MC** (interns, whose MC is unpaid, and staff on probation) or **Paid MC** (staff), **Payback** (off days worked to pay back No Pay Leave), then **Time Off** (days with approved time off, and their hours) and **Clock In/Out** (days clocked in). On the web each leave card also shows the balance left today and how it is worked out, from the shared leave-balance view (`src/lib/leave-balance-view.ts`, also behind the person page's Leave Balance card). They are counted the way the payslip counts them (`src/lib/pay-month-summary.ts`; `GET /api/employees/{id}/pay-month?month=YYYY-MM` and `/api/mobile/employees/{id}/pay-month`). The calendar's month totals show **Payback** instead of Time Off, and `/api/mobile/team-calendar` now returns the approved paybacks.
- **Login order: Google first** (23 Nov 2026) — the web login now leads with **Sign in with Google** for staff (their `@tertiaryinfotech.com` account), then **Email me a sign-in code** for interns and part-time staff; signing in with a password is the last option, a small grey link. The default password is no longer printed on the login page.
- **Finance sidebar order** (23 Nov 2026) — the Finance section now lists **Accounting**, then **Claim Management**, then **Payroll Management**.
- **Annual leave hard rules** (24 Nov 2026) — AL never goes negative: staff and interns can apply for annual leave only up to their **prorated** balance (plus carried-over days and Off In Lieu); advance AL is removed. With no AL left they can only apply for No Pay Leave. Checked on submission and again on every approval path — web, bulk and the emailed link (`src/lib/al-approval-guard.ts`). AL and MC are prorated as yearly days × completed months ÷ 12, rounded **down to a whole day** (7 days, 9 months → 5). AL resets on 1 January and unused days carry forward for one year only (capped at 4), run automatically every day in January by the 08:30 SGT roll-up (`src/lib/al-rollover.ts`). AL a year: staff 7, interns 3, with personal figures kept on each person's balance (some staff 12 or 18, two interns 7); a Settings default change no longer overwrites them. No Pay Leave stays a flat 14 days a year, not prorated. Interns have no MC: an MC from an intern (web or app) is filed as No Pay Leave automatically. Part-time staff have no annual leave, MC, No Pay Leave or compassionate leave; the API refuses all four.
- **AL beyond the balance becomes No Pay Leave in one click** (23 Nov 2026) — when an annual leave request is longer than the balance (earned + carried over + Off In Lieu), the leave form splits it: the working days the balance covers go in as AL and the rest as No Pay Leave, both submitted together (`splitAlExcess()` in `src/lib/leave-policy.ts`). The No Pay Leave days can be paid back on the Payback page. AL still never goes negative.
- **SOP and Trainers filter bars** (22 Nov 2026) — the SOP library (`/sop`) now filters with a **Category** dropdown beside the search box (counts follow the search, plus a result count and **Clear filters**), in the same style as the Trainers directory, instead of a row of category tabs; search and category are kept in the link (`?q=`, `?cat=`). The Trainers list shows 30 trainers per page with First · Back · page numbers · Next · End (kept in the link as `?page=`, back to page 1 when a search, filter or sort changes) instead of "Show more".
- **Company email for staff, enforced** (22 Nov 2026) — staff sign in only with an `@tertiaryinfotech.com` address; part-time staff (employment type Part time) and interns may use a personal email (`src/lib/login-policy.ts`). Every sign-in path checks it (password, email code, Google on the web and in the apps), no code is emailed to a refused address, and an open session ends at its next refresh. A session whose account email was changed or removed also ends at its next refresh.
- **Elevated roles are named** (22 Nov 2026) — only the people in `src/lib/role-policy.ts` may hold Admin, HR, Manager, Accountant or Trainer Admin (Alfred Ang: all; Tan Soik Ching: Admin and Trainer Admin; Jasmine Sho: Accountant; Deepa Arumugam: Trainer Admin). Everyone else is Staff or Intern. Role writes are refused, and sign-in keeps only allowed roles, so a role written straight into the database grants nothing.
- **Guardrail hooks** — `.claude/hooks/hrms_guard.py` fails any edit, and blocks any push, that removes the company-email or role checks from a sign-in path or a role write.
- **View As is Alfred's only** (`src/lib/view-as-policy.ts`); Trainer Admins (Deepa, Tan Soik Ching) get a **My view / Trainer Admin** switch instead.
- **Relevant notifications only** — `/api/notifications` (web bell and both apps) drops decided approval requests (each request alert carries `?request=<id>`), keeps only the newest roll-up of each kind and today's "away today" / birthdays, removes repeats and anything older than 30 days (`src/lib/notification-relevance.ts`).
- **Alerts per role** — admins: every leave, MC, time-off, claim and payback request; accountants: new expense claims, the weekly bank reconciliation and a Monday 07:00 **Finance to clear** notice (claims to approve or pay, bank expenses not yet in QuickBooks, reconciliation lines to review); interns: missed clock-in / clock-out; staff: each approval decision.
- **Staff list is admin-only in the apps too** — `GET /api/mobile/employees` returns 403 to non-admins (as the web's Staff / Interns pages); staff and interns get an SOP tab instead of Team.
- **SOPs in the apps** — `GET /api/mobile/sops` (any signed-in employee) returns the Standard Operating Procedures, so the apps show them natively instead of opening `/sop` in a browser that is not signed in.
- **Finance details for the apps** — `GET /api/mobile/finance/transactions?direction=CREDIT|DEBIT&month=YYYY-MM` and `GET /api/mobile/finance/statements` (admin / accountant) feed the accountant Home's Income, Expenses and Bank statements screens.
- **Dashboard matches the decision email** — the staff and intern dashboard shows the leave summary's figures from the same calculation, in order of importance for pay: **AL balance (prorated)**, **No Pay Leave balance** (14 a year, not prorated), **MC balance (prorated)** ("None" for interns), **Payback** (interns; staff only if they have one) and **Time off** (interns, hours), plus Off In Lieu when a balance is left. Each tile says how it is worked out.
- **Off In Lieu vs Payback** (27 Nov 2026) — working a public holiday that falls on one's own working day earns **Off In Lieu**; any other off day worked (a weekend, a weekly off day) is a **Payback** against No Pay Leave or, for interns, MC (`src/lib/off-in-lieu.ts`). The weekend OT log is no longer used. The Payback page is for interns; annual leave can still stand in for a No Pay Leave day (not an MC day).
- **Staff and interns have separate pages** — Staff Management (`/employees`) lists present and past staff, and the new Intern Management (`/interns`) lists present and past interns. Both open on active people; the status filter has Active, Past and Present and past. The calendar's person filter lists every active staff member and intern.
- **Analytics dashboard** (`/dashboard/analytics`, from the Analytics button on the admin dashboard) — the last 12 months of bank revenue and expenses, leave and MC per person, and headcount. Filters: period (3 / 6 / 12 months), All / Staff / Interns, a person, leave type, and expense category (click a category to leave it out). Every chart has a hover tooltip and a Table view; the tiles use the same filtered numbers.
- **App API for the same features** — `GET /api/mobile/analytics` (approvers only) returns the analytics data for the iOS and Android apps, and `/api/mobile/team-calendar` marks each leave entry as staff or intern for approvers. Since 20 Nov 2026 it also returns each leave's colour category (only where the type may be shown), approved time off and intern Off Days, birthdays for approvers, everyone's workdays for shading off days, emoji holiday titles and the colour legend; `/api/mobile/profile` adds the Work Schedule (working days, off days, office hours) and `/api/mobile/summary` the role tiles (own leave summary, accountant finance figures, Trainer Admin counts). Admins and accountants get no leave or MC balance tiles (they apply for neither; the web Leave pages send accountants home); `?view=staff|intern` previews them and `?view=accountant` adds the finance tiles. All fields are additive, so older app builds keep working.
- **Workforce breakdown** — three donut charts on the admin dashboard: gender, age group and ethnic group of active people, with a Staff / Interns / All control. Ethnic group is a new optional field on each person's page (Chinese, Malay, Indian, Eurasian, Others); it shows "Not recorded" until it is filled in.
- **Trainer KPI board and ACLP filter** — Trainer Admin opens on ACLP trainers in alphabetical order. An ACLP / Non-ACLP / All control filters the list, and the three tiles (total, ACLP, non-ACLP trainers; applicants are not counted) do the same.
- **Simpler admin dashboard** — the KPI row is three tiles: full-time staff, interns and pending approvals. Leave, MC, alerts and intern hours are on Analytics and HR Insights.
- **Calendar filter** — in the admin view, a "Leave shown for" list picks one person, so the calendar shows only that person's leave. Holidays and events always show.
- **Phone notifications for every decision** — the requester now gets an in-app notification (and a push on the iOS and Android apps) when a leave, MC, time-off or expense request is approved or rejected, including decisions made from the emailed Approve / Decline links and expense decisions, which were missing before. Admins already get one for every new request.
- **Light, Dark or System appearance** — choose in **My Profile → Appearance**. The default is System (follows the device); the choice is saved in that browser rather than on the account. Light is the premium-blue look that matches the iOS app.
- **App download links in the top bar** — App Store and Google Play buttons sit next to the refresh button on every signed-in page (in the avatar menu on phones).
- **Readable light theme** — secondary text, status colours and icons were darkened to at least 4.5:1 contrast on white, and a unit test (`src/lib/__tests__/appearance.test.ts`) keeps them there. Cards are white on a deeper page tint with firmer borders, so panels, tables and inputs stand apart from the page. Every admin page was checked against screenshots after the change.
- **Faster pages** — database indexes on leave requests, expense claims, notifications, attendance, timesheets and calendar events; the dashboard, calendar, leave and expense pages load their data in parallel.

- **Contract-period internship AL pools (retired 24 Nov 2026)** — the `periodStart` / `periodEnd` pool (`scripts/configure-internship-leave.ts`) is still supported in code, accruing its yearly rate × completed months ÷ 12, but no balance uses it now: every intern is on a calendar-year balance that resets on 1 January.
  - An audited reconciliation can retain previously allocated days in the AL balance's `earned` field. For fixed periods only, this is a minimum earned-to-date value, capped by the original contract total. Normal accrual catches up naturally; the retained allocation is not added again or carried into a new entitlement.

Recent additions (November 2026):

- **TIA HRMS rebrand** — the product is now **TIA HRMS** everywhere (web title, login, emails, PWA, desktop and mobile apps) with a premium-blue palette: navy `#0D1638` → `#1A2F86` → royal `#2F5BE6`, gold `#F5B83D` as the single accent. All apps share the iOS app icon. The company name/logo on screens and payslips stays DB-driven (`CompanySettings`).
- **Mobile Trainer directory** — `GET /api/mobile/trainers` and `/api/mobile/trainers/[id]` (TRAINER_ADMIN only; same handlers as the web API) and `canManageTrainers` on `/api/mobile/summary`, so the native apps can show a Trainers tab.
- **Trainer contact list for everyone** — `GET /api/mobile/trainers/contacts?q=` gives every signed-in staff member and intern the trainers' contact details (name, email, phone, training certs, skills, courses; no NRIC, no applicants) for the apps' More → Trainers screen. Long certificate titles are shown as their short code (ACLP, ACTA, DACE, DDDLP).
- **Phone push notifications** — the native apps register their APNs / FCM token with `POST /api/mobile/push-token` (`DELETE` on sign-out; `DeviceToken` table). Every in-app notification is also pushed to the recipient's phones (`src/lib/push.ts`, hooked in `src/lib/prisma.ts`): interns get missed clock-in/out reminders, admins get each new leave / MC / NPL, time-off and expense-claim request. Credentials in `CompanyCredential`: `APNS_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `FCM_SERVICE_ACCOUNT_JSON`.

- **Trainer Admin** (`/trainers`, role `TRAINER_ADMIN`) — a directory of every ACTA trainer (LMS/TMS trainers, the ACTA Trainers folder on the admin's Mac, and trainer applications found in email) with one profile page per trainer: name, NRIC (masked, click to show), tel, email, education, professional certifications (PMP, CCAR-F, CFA…), skills (Articulate, Python…), work experience, courses taught and recent classes. Filter by **ACLP / ACTA / DACE / DDDLP**, **finance background**, **IBF Fit and Proper declaration on file**, skills and certifications; search across name, skills, courses and education. Skills also come from the classes a trainer taught in the last 2 years (TMS courses + class invitations from the sales@ calendar), mapped by `src/lib/trainer-skills.ts` (e.g. *Mastering Articulate Storyline 360* → **Articulate 360**), and a skill filter matches synonyms and courses taught (union only — skills are never removed). Trainer names follow the house rule *FULL NAME IN CAPITALS*, `(DR)` for doctorates — the same names as the ACTA Trainers folders. Data is pushed from the Mac (`scripts/trainers/`, or `POST /api/agent/trainers/import` with the agent API key); Trainer Admin edits survive re-imports.
- **Bank Reconciliation vs QuickBooks** (`/accounting/reconciliation`, admin/accountant) — matches imported DBS bank transactions against QuickBooks expenses, deposits, payments and transfers (exact amount + direction within ±3 days, ranked by payee/reference similarity; amount mismatches flagged), with manual match/unmatch, "reviewed" notes, and a balance summary. Read-only QuickBooks client with token refresh and retries (`src/lib/quickbooks/client.ts`).
- **Scheduled agents** (Settings → Cron Jobs, each with last run / status / Run Now; called by Coolify → the app's Scheduled Tasks with `Authorization: Bearer <CRON_SECRET>`; the timetable is on the Schedules page): QuickBooks liveness monitor (Mon 07:00 SGT), weekly bank reconciliation (Mon 08:00 SGT), intern missed clock-out reminder (daily 21:00 SGT) and admin roll-up (daily 08:30 SGT), HR compliance agent (Mon 08:30 SGT). Alerts go to both admins as an in-app notification plus one email (To Tan Soik Ching, Cc Alfred Ang); alert emails to staff and interns (missed clock-in/out) are CC'd to both admins.
- **Leave policy and intern attendance** — strict monthly proration of AL/MC (whole days), a flat 14-day No Pay Leave cap for staff and interns (not prorated), AL beyond balance redirected to No Pay Leave, no paid MC for interns, mandatory intern clock in/out with missing-punch corrections, and an admin HR overview on the dashboard (see Leave Management below).
- **Claude Code guardrails** (`.claude/settings.json`, `.claude/hooks/hrms_guard.py`, `.claude/rules/`) — block destructive Prisma commands against the production database (every `db push` is previewed and must be additive), block committing PII paths, run the related business-logic tests after edits, and gate pushes on `tsc` + `vitest`.

Earlier additions (August 2026):

- **AI agent leave & MC summary API** (`GET /api/agent/leave-summary?month=YYYY-MM[&format=json|markdown]`) — read-only monthly report of every active staff member and intern (plus anyone who left during the month) for an external AI agent to pull on a schedule. Returns approved vs pending days per leave type (AL, MC, CL, NPL, AL_OT) counted as working days inside the month — leaves crossing a month boundary are split and half days respected — intern hourly time-off, year balances, and company totals; `format=markdown` returns a ready-to-send report. Authenticated with `Authorization: Bearer <AGENT_API_KEY>`, the key stored in `CompanyCredential` and managed (generate / rotate) under **Settings → Credentials → AI Agent API Key**; `month` defaults to the previous month in SGT. Admins see the same report in the native apps via `/api/mobile/leave-summary?month=YYYY-MM` (session auth, defaults to the current month).
- **Google Drive connection hardening** (Settings → Credentials → Google OAuth) — the stored Google OAuth refresh token drives both outbound email **and** Drive uploads (CPF statement archiving, payslip PDFs), so it must be minted with **both** scopes: `https://mail.google.com/` and `https://www.googleapis.com/auth/drive`. The credentials card now says so, and a new **Test Drive** button (`/api/settings/test-drive`) verifies token refresh *and* write access to the shared CPF Drive folder in one click. An expired/revoked token now surfaces an actionable message on the CPF upload page instead of a raw `invalid_grant`. Pasted credentials are sanitised (quotes/whitespace) and fall back to `GMAIL_*` env vars.
- **One-click Google token renewal** — a **Sign in with Google** button on the credentials card runs the OAuth consent flow in-app (`/api/settings/google-oauth/start` → `/callback`) and saves the new refresh token (and connected account email) straight into `CompanyCredential`. One-time setup: register `<app-origin>/api/settings/google-oauth/callback` as an authorised redirect URI on the OAuth client in Google Cloud Console.

Earlier additions (July 2026):

- **Web clock in / out** (`/attendance`) — one-tap Clock in / Clock out for staff and interns, mirroring the native app: live running timer plus a **monthly daily history** (date, check-in, check-out, hours) with month navigation, total hours and days worked. A punch with no clock-out shows the **hours so far** when it is today, or **"No clock-out"** for an earlier day (a missed clock-out, so it adds no hours). Web and mobile write the same `AttendancePunch` rows (one per employee per Singapore calendar day) via a shared `src/lib/attendance.ts`, so every record lands in the database regardless of device.
- **Timesheet** (`/timesheet/overview`, admin; the old Intern Attendance page `/attendance/overview` redirects here) — one page for interns: missing-punch approvals, Off In Lieu approvals (shown only when there are any), and every intern (`employmentType = INTERN`: all active interns, so zero-check-in interns are visible, plus interns who left but punched that month; staff are not listed), with days worked, total hours, last check-in and a live "Working" badge; select a row to open that intern's daily check-in / check-out history. Served by `/api/attendance/summary` (admin only) and `/api/attendance/history?month=YYYY-MM[&employeeId=]`, mirrored 1:1 at `/api/mobile/attendance/{summary,history}` for the native apps.
- **Time Off requests** (`/time-off`) — short partial-day absences (exams, emergency, unpaid, others) measured in hours on a single date, plus a full-day **Off Day** for interns; needs manager sign-off but never touches leave balances. Admin view doubles as the approvals queue.
- **Generate payroll from a CPF submission** (Payroll Management → CPF Submission, `/payroll/cpf-submissions`: the upload, with every past statement under it):
  - **Payroll vs CPF reconciliation** (Payroll Management → Process Payroll, `/payroll/generate`): for the chosen pay period, every staff payslip next to the filed CPF statement (gross, employee CPF, employer CPF, take-home), with differences and people on one side only listed first. Read-only, admins only; interns are left out (`src/lib/payroll-cpf-recon.ts`).
  - Admin uploads the CPF EZPay **Confirm Employee Details** PDF; the pay period, ordinary/additional wages and per-employee CPF are read straight from the statement, so payslips match what was actually filed with the CPF Board (CPF is taken verbatim, not recomputed).
  - Rows are matched to employees by **CPF account number (NRIC) first**, then exact name, then fuzzy name tokens — CPF prints names as per NRIC, which often differ from the HRMS record. Ambiguous rows are reported as unmatched rather than guessed, and cannot be selected.
  - **No Claude login needed** (25 Dec 2026): the statement, either CPF printout (Confirm Employee Details or View Employer Submission), is read by rule (`src/lib/cpf-statement-text.ts`) and must add up to its own totals (every row, every column) or it is refused; the Claude Agent SDK is only the fallback for an unusual layout. Statements are filed in Drive as `MM_YYYY.pdf`, one per month; a re-upload puts the old file in the Drive bin.
  - One-shot **Upload & Process Payroll** button: the PDF is archived to the shared CPF Google Drive folder first (a failed archive aborts the run), then the month's payslips are created/updated automatically for every matched employee; unmatched rows are listed with a fix hint instead of blocking.
  - Parsing runs on the **Claude Agent SDK under the company's Claude subscription** (OAuth token from `claude setup-token`, stored as `CLAUDE_API_KEY` in Settings → Credentials) — no pay-as-you-go API keys.
  - Claude auth failures are classified instead of masked: a token whose Claude organization has **disabled subscription access for Claude Code** (403 `oauth_not_allowed_for_organization`) is reported as such — re-issuing from the same org won't help, so generate the token from an account whose org allows Claude Code (e.g. a personal Pro/Max plan). Only a genuinely invalid/expired token gets the "expired" message; other SDK errors surface verbatim.
- **Sidebar sections** — Dashboard, then **My Stuff** (My Profile, Calendar; in every view, the accountant view included), **People** (Staff, Interns, and "Trainers" for Trainer Admin holders; an admin sees Trainers in the admin and Trainer Admin views only), **Processes**, **Finance** (Accounting, Claim Management, Payroll Management), **Documents** and **System**. Each heading folds its section (remembered per browser), and a section with nothing visible for the user's role is not drawn. Calendar is also in the avatar menu.
- **Payroll Management sidebar dropdown** — expands into **Payroll**, **Process Payroll** (admin-only: Payroll vs CPF reconciliation, salary Excel upload, auto-generate) and **CPF Submission** (CPF statement upload, admins only; past statements, admins and accountants).
- **SOP library** (`/sop`) — 46 standard operating procedures from Tertiary's TPQA Policy & Operations Manual (v4.0) plus the company **Leave Policy** SOP, stored in the `Sop` table and grouped by function (Operations, Learner Services, Assessment, Course Development & Quality, Trainers, Marketing, Finance, Funding & Grants, Governance & Compliance, Human Resources), with a search box and a Category dropdown kept in the link (`?q=`, `?cat=`); each SOP has numbered steps with owner and deadline and its source section. Seed: `npx tsx scripts/seed-sops.ts [--apply]` (source `src/lib/sop-data.ts`).

Earlier additions (May 2026):

- **Editable Compensation cards on the employee profile**
  - Staff card always renders (even before any salary is entered); admin edits **Basic Salary** inline with a pencil-icon Save flow.
  - **Intern Compensation** card is allowance-only with CPF rows fixed at $0 (CPF skipped). Only the two admins can save either card (26 Nov 2026).
  - Saving either card auto-regenerates the **current-month payslip** and replaces the Drive PDF.
- **Managers card** — admin can **add or remove approvers** directly from the employee detail page (dropdown of all active staff). Approval request emails (leave of every type including MC and No Pay Leave, expense claims, time off) go To Tan Soik Ching and Cc Alfred Ang, the two HRMS admins; addresses under Settings → Company → Approval emails are CC'd too. The emailed Approve / Decline links act on the click and show a year-to-date summary. Every leave, expense or time-off decision, on every path (email link, web, bulk, app), sends the requester a **decision email** (`src/lib/decision-email.ts`, CC both admins) with the status, the request and the summary (leave: prorated AL balance, prorated MC balance, No Pay Leave balance, paid leave taken). **Login OTP emails** go to the requester only, never Cc'd, and the sending mailbox's own copy is taken out of its inbox (`removeSenderInboxCopy()` in `src/lib/send-email.ts`).
- **Bulk approval** — admins / managers can select multiple PENDING items (checkbox column with select-all) and approve in one shot on:
  - Leave / Medical Leave (`/api/leave/bulk-approve`) — keeps balance accounting, calendar events, and notifications consistent
  - Expense Claims (`/api/expenses/bulk-approve`)
- **Editable Payslip Template** (Settings → Payslip Template):
  - Editable **Title** (e.g. `Payslip for the Month {MONTH}`), **Header Note**, and **Footer / Remarks**
  - Live full-document preview (logo, salary table, CPF rows) rendered with dummy values
- **Editable Email Templates** with live render preview (Subject + Body) using dummy variable values.
- **Payroll page revamp**:
  - Removed Total Paid / Pending Payments KPI cards
  - Pagination at **50 / page**, sorted by date descending
  - Per-row **Regenerate** icon to rebuild a payslip's PDF after edits, and an **Edit Gross** modal (**Edit Allowance** for interns; admins only)
  - Payslip filenames are now `<Name>-MM-YYYY.pdf`
- **Month-end payroll** — on the 1st to 3rd the 08:30 SGT daily run makes the payslips the CPF statement does not cover (interns always; staff from base salary when no statement was uploaded), then tallies every staff payslip with the CPF statement. `/api/cron/payroll` is a manual trigger.
- **Employee directory polish**:
  - `E####` for staff, `I####` for interns (4-digit, separate counters)
  - Default sort by `employeeId`, default filter to **Active**, **20 / page** pagination
  - **Create Intern** form locks employment type to "Intern"; `User.roles` is force-set to `["INTERN"]` even when reusing a Google OAuth account
  - "Role" column renamed to "Job Function" for clarity; new **Accounting** job function; the old "Intern" job function renamed to "Software Development"
- **Branding-aware footer** — "Powered by <Company Name>" pulled from `CompanySettings.name`, shown on every dashboard page.
- **Dev server pinned to port 3080** (`npm run dev` runs `next dev -p 3080`; `npm run dev:turbo` adds `--turbo`).

## Features

### Authentication & Authorization
- **Login order** — Google (staff) first, then an emailed sign-in code (interns and part-time staff), then password as a small link; the default password is never shown on the login page
- **Google OAuth** social login via NextAuth v5 (Auth.js)
- **Email sign-in code** (OTP) and **credentials login** (email/password, bcrypt hashing)
- Role-based access control: **Admin**, **HR**, **Manager**, **Staff**
- **Company email only for staff** — personal email only for Part time staff and interns (`src/lib/login-policy.ts`)
- Admin/Staff **view toggle** — admins can switch between management and personal views
- JWT-based sessions with automatic role and employee data refresh
- Middleware-protected routes with `needsSetup` redirect for new OAuth users
- **Inactive employee blocking** — employees with INACTIVE status are denied login (both credentials and OAuth)
- HR management routes (`/payroll/generate`, `/settings`) restricted to ADMIN/HR/MANAGER via middleware
- Dev quick-login buttons for testing (development mode only)
- **Password change** — users can change their own password from Profile page
- **My Profile layout** — the page opens on the person's photo, name, job title, status and employee ID (with the Edit button), then the Work Schedule card, then the detail cards (21 Nov 2026)
- **Admin password reset** — admins can reset any employee's password to the default via employee edit sheet

### RBAC (Role-Based Access Control)
- **Admin view**: full access to all employees, leave requests, expenses, payroll, and settings
- **Staff view**: can only see own leave, expenses, payslips, and personal profile
- View toggle lets admins preview the staff experience
- **Trainer Admin** (`TRAINER_ADMIN`) is a separate role held alongside a person's normal role; only it opens the Trainer Admin page (trainer records hold NRIC). It never becomes the primary role, so it does not change anyone's dashboard or view. Admins who hold it can switch to it in the **View As** menu (**Trainer Admin** view: opens the trainer directory, with a sidebar of Dashboard, My Stuff, People → Trainers and SOP, and a dashboard of trainer counts). Signed-in sessions re-read their roles from the database every 5 minutes, so a newly granted role appears without signing out
- **Appearance.** Light / Dark / System via next-themes (`src/components/providers.tsx`, default `system`, storage key in `src/lib/appearance.ts`, which also lists the accounts that start on Light). The code is written dark-first, so `src/lib/theme-palette.ts` exposes CSS variables: Tailwind's own scales on `.dark`, the adapted light premium-blue palette on `:root` / `.light`. Solid fills that need real white text use `text-on-color` (`bg-on-color` for real white surfaces); wrap a fixed-light surface in `className="light"`.
- **Demo accounts are hidden.** The App Review login(s) (`E9999`, `src/lib/demo-accounts.ts`) are dropped from every employee list and count by a Prisma extension in `src/lib/prisma.ts`; `scripts/create-demo-employee.ts` no longer seeds sample leave/claims/timesheets unless `--with-samples`.
- **View As** switches reload the page for the chosen view straight away (the switch refreshes the router cache, so no page rendered for the previous view is shown).
- **Tables** keep one line per row; long reasons and comments open in a dialog (`src/components/ui/text-view-dialog.tsx`). Trainer Admin has a skill / certification search with suggestions and click-to-mail / call / WhatsApp / copy contacts.
- **One canonical host.** Page visits on the `hrms.tertiaryinfo.tech` alias are redirected (308) to the `AUTH_URL` host (`hrms.tertiaryinfotech.com`) so Google sign-in's PKCE cookie and callback share a domain; `/api/*` is never redirected, so the native apps keep working on either host (`src/lib/canonical-host.ts`).
- Settings page restricted to admin view only
- Employee list filters and edit buttons hidden in staff view
- All API routes enforce role-based permissions

### Dashboard
- Real-time overview of HR metrics with role-aware stats
- **Admin view**: pending leave requests, pending MC, pending expense claims
- **Staff / intern view**: AL balance (prorated), No Pay Leave balance (14 a year, not prorated), MC balance (prorated; "None" for interns), Payback and Time off (interns), the same figures as the leave summary in the decision email; Off In Lieu when there is any
- Recent activity feed (expenses and leave requests), filtered by role
- Quick action cards for common tasks

### Staff Directory
- Complete employee database with search and filters
- Grid and list view options
- Inline employee editing via slide-out sheet (admin only)
- Personal info, employment details, and salary management
- **Add Employee** — admin form with personal, employment, and salary info (localStorage draft, strict validation)
- **Status management** — dedicated tab with color-coded status cards (Active, On Leave, Inactive, Resigned, Terminated)
- **Password reset** — an admin can give an employee a random temporary password (shown once); shared starting passwords no longer sign anyone in
- Manager assignment and organizational hierarchy

### Leave Management
- **Leave types**: Annual Leave (AL: staff 7 days, interns 3; personal figures per balance), Medical Certificate (MC: 14 days; none paid for interns), Compassionate Leave (CL: 3 days), No-Pay Leave (NPL: up to 14 days/year for staff and interns, not prorated, unpaid)
- **Leave policy** (`src/lib/leave-policy.ts`): AL can never go negative — AL beyond the prorated balance (earned + carried over + Off In Lieu; no advance) is rejected at submission and at approval with guidance to apply for the excess as No Pay Leave; NPL requests beyond the 14-day yearly cap are rejected; interns' MC requests are submitted as No Pay Leave (the API rejects a paid MC from an intern). Interns are users whose roles are exactly `["INTERN"]`.
- **Where requests appear**: `/leave/medical` lists medical leave; `/leave/annual` lists everything else, including No Pay and Compassionate Leave, for staff and approvers
- **Half-day leave** (AM/PM) — available for Annual Leave only, single-day or multi-day with first/last day half
- **Monthly accrual proration** for Annual Leave and Medical Leave (No Pay Leave is not prorated) — allocation = entitlement x completed months served this year / 12, rounded down to a whole day (7 days, 9 months → 5.25 → 5). Months count from the join date (1 Jan for earlier joiners) and a month counts only once complete (joined 1 Sep, on 9 Nov → 2 months)
- **Intern and accountant attendance**: interns and accountants (Accountant role without Admin / HR / Manager) must clock in and out; a daily 21:00 SGT job reminds anyone who forgot, an 08:30 SGT roll-up goes to the admins, and they submit a missing clock-in/out on `/attendance` for an admin to approve on the admin **Timesheet** page (`/timesheet/overview`). **Intern off days**: weekly off days are the days left unticked in the intern's **Workdays** (the employee page shows "Off days: …"), and an extra day off is requested as a Time Off **Off Day**; neither expects a clock-in, so no reminder or missed-punch alert is raised (a forgotten clock-out after an actual clock-in still is). Only interns, and the accountant view, see "Clock In/Out" and "Timesheet" in their menu; staff log weekend / public-holiday work under **Off In Lieu**
- **HR compliance agent** (`/api/cron/hr-compliance`, Mondays 08:30 SGT): NPL near/over cap, MC above entitlement or patterned, AL beyond entitlement, repeated missed punches — emailed and notified to the admins; the same alerts show on the admin dashboard
- **Year-end rollover** — automatic: every day in January the 08:30 SGT roll-up resets AL for the new year and carries forward the unused part of last year's own prorated AL, for one year only (days carried in are used first and lapse), up to the cap under Settings → Leave Policy (currently 4 days); MC/CL/NPL reset. Manual: `POST /api/leave/rollover` (`{ fromYear, dryRun }`) or `npx tsx scripts/year-end-rollover.ts --year <y> [--dry-run]`
- Leave balance tracking per employee per year with carry-over support
- Dashboard shows Entitlement, Allocation (pro-rated), Carry-over, Leave Taken, Leave Rejected, and Remaining Balance
- **Leave request form** with date range picker, day type selector (Full Day / AM Half / PM Half), and reason
- MC submission with **doctor's certificate upload** (files stored locally; cloud storage pending)
- Admin approval/rejection workflow with optional rejection reason
- **Admin reset** — reset approved/rejected leave back to pending (with audit log)
- Staff can **edit** (change dates/reason) or **cancel** pending leave requests
- **Overlap prevention** — server-side detection blocks conflicting dates (two half-days on same day allowed)
- Status filtering (Pending, Approved, Rejected, Cancelled) with sortable columns
- Automatic balance deduction upon approval
- Calendar sync — approved leave/MC events automatically appear on the calendar

### Time Off (hourly)
- Short single-day, hour-based absence requests — separate from leave, no balance deduction
- Reasons: **Off Day (full day)**, **Exams**, **Emergency — Pls approve**, **Unpaid Leave**, **Others — Pls specify** (detail required)
- **Off Day** (interns): a whole day with no times to pick, stored as 0 hours and counted separately ("Off Days in <year>"); once approved the missed clock-in check skips that day. Native apps receive it as `OTHERS` + "Off Day (full day)" (`appSafeTimeOffReason()`) so shipped builds keep decoding
- Manager approval workflow (approve with comment / reject with reason), staff cancel while pending
- Same-day overlap prevention and in-app notifications for both parties

### Payroll
- Singapore CPF contribution calculations using `decimal.js` for precision
  - Employee contribution: 20% (age ≤55), with age-based rate adjustments
  - Employer contribution: 17% (age ≤55), with age-based rate adjustments
  - Monthly OW ceiling: $8,000
  - Annual wage ceiling: $102,000
- **Excel upload** — admin can upload an Excel file with salary and CPF data; payslips are auto-generated or overwritten for the selected month
  - Flexible column matching (supports "Basic Salary", "BasicSalary", "Basic", etc.)
  - Employee matching by Employee ID or Name
  - Detailed upload results with per-row error reporting
- **CPF submission upload** — admin uploads the CPF EZPay "Confirm Employee Details" PDF and payslips are created from the figures actually filed with the CPF Board
  - Pay period, ordinary/additional wages and per-employee CPF are parsed from the statement; CPF is used verbatim rather than recomputed
  - Employees matched by CPF account number (NRIC) first, then exact name, then fuzzy tokens; ambiguous rows are surfaced as unmatched, never guessed
  - Reviewable preview table before any write; opt-in overwrite of existing payslips; PDFs archived to Google Drive
- **Auto-generate payroll** from employee salary data with CPF calculations
- Monthly payslip generation with PDF download
- Payment status tracking (Generated, Finalized, Paid)
- Admin payroll table with employee details and CPF breakdown

### Expense Claims
- Category-based expense submission (Transport, Meals, Equipment, etc.)
- **Receipt upload** with file attachment support (files stored locally; cloud storage pending)
- **Expense submission form** with date, amount, and description (future dates blocked)
- Staff can **edit** or **cancel** pending expense claims
- Approval workflow for managers and admins with optional rejection reason
- **Admin reset** — reset approved/rejected expenses back to pending (with audit log)
- Multiple status states (Pending, Approved, Rejected, Cancelled, Paid)
- Status filtering with sortable columns
- YTD expense claim amount displayed on staff dashboard
- Admin and staff views with appropriate filtering

### Calendar
- **Personal planner** — each user's events are fully private (admins cannot see other employees' events)
- Full calendar month view in the Planner app layout: weeks starting Monday, adjacent-month days greyed, tinted event chips with "+N", today circled, and an agenda for the selected day below the grid
- **No Pay MC** (25 Dec 2026) — an MC with no pay (interns, and staff on probation) is filed as No Pay Leave with a reason starting "Sick leave (MC)"; the calendar (month, day and the apps), the Leave list, the leave history on a person's page and the Month for Pay card (web) call it **No Pay MC** instead of No Pay Leave (`leaveDisplayName()` in `src/lib/calendar-details.ts`). Wording only: balance, colour and pay are unchanged
- **One colour per activity**, defined once in `src/lib/calendar-categories.ts`: Public Holiday, Annual Leave, Medical Leave, No Pay Leave, Other Leave, Time Off, Meeting, Training and Company Event. Approved time off and intern Off Days appear on the calendar too, and the person filter covers both leave and time off
- **Every Singapore public holiday** shown (the seeded `PublicHoliday` list plus admin-added holiday events), each holiday cell on a light grey background; the day page shows a public-holiday banner. The native apps get the same list from `/api/mobile/team-calendar`.
- Approved leave/MC automatically synced as calendar events
- **Hover details** — hovering an event opens a card with its details: leave type, dates, days, the reason given and whether an MC was uploaded; time off shows the time, hours and reason. Hovering "+N" lists the events that did not fit, and the day agenda shows the same lines (`src/lib/calendar-details.ts`)
- **Type filter (admin view)** — a "Show" row of colour chips filters the calendar by Medical Leave, Annual Leave, No Pay Leave, Time Off and the other activity types (pick several; All clears). It combines with the person filter and doubles as the colour legend
- **Month totals for everyone** — with "Everyone" picked, the admin calendar shows the month's total annual leave, medical leave, no-pay leave and paybacks (off days worked to pay back No Pay Leave; shown instead of time off since 26 Nov 2026) of all staff and interns together; picking a person shows that person's totals
- **Add Event popup** — "Add Event" on the calendar and the day page opens the event form in a dialog, so you stay on the calendar (`src/components/calendar/add-event-button.tsx`)
- **Clock-ins on the calendar** — interns and accountants see one "✅ In 09:02 · Out 18:05" entry per day on their own calendar; the admin calendar shows them once that person is picked (never under Everyone), and the month row adds "Working Days" (days with a clock-in). Web only (`src/lib/calendar-attendance.ts`)
- **Leave visibility**: admin view shows all employees' leave; "Show as Staff" mode and staff role see only own leave
- Day detail view with event cards showing title, type, and time
- Add/edit/delete events with ownership enforcement
- Event type legend with color indicators
- Month navigation (prev/next) and Today button

### Trainer Admin (`TRAINER_ADMIN` role only)
- Directory with headline counts (trainers, ACLP, ACTA, DACE, DDDLP, finance background, IBF Fit declaration, applicants) that double as one-click filters; filters live in the URL so searches can be bookmarked; 30 trainers per page with First · Back · page numbers · Next · End (`?page=`)
- Profile page per trainer: identity and contact, accreditation flags, certifications, education, skills, work experience, courses taught, recent TMS classes, Google Calendar classes, evidence files on record, admin notes; **Edit** and **Add trainer**
- Import pipeline: `python3 scripts/trainers/export_planner_trainers.py` → `npx tsx scripts/trainers/import-trainers.ts [--dry-run]`; ACTA folder renames to the naming rule with `python3 scripts/trainers/rename_acta_folders.py [--apply | --undo <manifest>]`. Exports land in the git-ignored `.trainers/` (PII)

### Bank Reconciliation (Admin / Accountant)
- `/accounting/reconciliation`: matched, amount mismatch, unmatched-in-bank and unmatched-in-QuickBooks tabs, period and account pickers, QuickBooks health badge with "Check now"
- Runs and matches are stored (`BankReconciliation`, `BankReconciliationItem`); manual matches carry into later runs

### Settings (Admin Only)
- Company information management (name, UEN, address, phone, email, website)
- Approval email routing for leave/expense/MC notifications
- **Year-end leave rollover** — admin triggers via button; AL carries forward, MC/CL/NPL reset

### AI Chatbot
- HR assistant powered by Google Gemini / OpenAI / Anthropic (via AI SDK)
- Context-aware responses about HR policies, leave, CPF, and expenses
- Floating chat widget accessible from any page

### Privacy Policy
- Publicly accessible at `/privacy-policy` (no authentication required)
- Covers data collection, usage, third-party sharing, retention, and account deletion
- Linked from login page footer

### Progressive Web App
- **PWA** — installable from browser on any device
- Responsive layout with mobile hamburger menu + bottom tab navigation
- Safe area support for notched devices

### Mobile Apps
Native iOS and Android companion apps (**TIA HRMS**, following the iOS design system) talk to this
web app over its JSON API (`/api/mobile/*` + `/api/auth/google-mobile`). Leave submissions return
machine-readable codes (`AL_EXCEEDS_BALANCE`, `INTERN_MC_NOT_PAID`, `NPL_CAP_EXCEEDED`) so the apps can
offer "Apply as No Pay Leave". Both are published and linked from the login page and the dashboard top bar:

[![Download on the App Store](https://img.shields.io/badge/App_Store-Download-000000?style=flat-square&logo=apple)](https://apps.apple.com/sg/app/tertiary-hrms/id6759821144)
[![Get it on Google Play](https://img.shields.io/badge/Google_Play-Get_it_on-414141?style=flat-square&logo=google-play)](https://play.google.com/store/apps/details?id=com.tertiaryinfotech.hrportal)

- **iOS** — [apps.apple.com/sg/app/tertiary-hrms](https://apps.apple.com/sg/app/tertiary-hrms/id6759821144)
- **Android** — [play.google.com/store/apps/details?id=com.tertiaryinfotech.hrportal](https://play.google.com/store/apps/details?id=com.tertiaryinfotech.hrportal)

The login page uses a two-column layout — branding, headline and both store
badges on the left, the sign-in card on the right — collapsing to a single
stacked column on mobile.

---

## Tech Stack

<table>
  <tr>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/nextjs/nextjs-original.svg" width="40"/><br/>Next.js 14</td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/typescript/typescript-original.svg" width="40"/><br/>TypeScript</td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/tailwindcss/tailwindcss-original.svg" width="40"/><br/>Tailwind</td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/postgresql/postgresql-original.svg" width="40"/><br/>PostgreSQL</td>
    <td align="center"><img src="https://cdn.jsdelivr.net/gh/devicons/devicon/icons/prisma/prisma-original.svg" width="40"/><br/>Prisma</td>
  </tr>
</table>

| Category | Technology |
|----------|------------|
| **Framework** | Next.js 14 (App Router, SSR) |
| **Language** | TypeScript 5.7 |
| **Styling** | Tailwind CSS + shadcn/ui |
| **Database** | PostgreSQL (Coolify) |
| **ORM** | Prisma 6.2 |
| **Authentication** | NextAuth v5 (Auth.js) — Credentials + Google OAuth |
| **AI/LLM** | AI SDK (Gemini, OpenAI, Anthropic) |
| **CPF Calculator** | decimal.js for precise Singapore CPF calculations |
| **Excel Parsing** | exceljs for payroll upload |
| **PDF** | jsPDF + jspdf-autotable |
| **Testing** | Vitest + Playwright |
| **Deployment** | Coolify (self-hosted) |

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm
- PostgreSQL database (via Coolify or local)
- [Google Cloud Console](https://console.cloud.google.com) project (for OAuth)
- AI API key (Google Gemini, OpenAI, or Anthropic — optional, for chatbot)

### Installation

```bash
git clone https://github.com/alfredang/tertiary-hrms.git
cd tertiary-hrms
npm install
```

### Environment Setup

```bash
cp .env.example .env.local
```

Edit `.env.local` with your credentials:

```env
# Database (PostgreSQL)
DATABASE_URL="postgresql://user:password@host:5432/database"
DIRECT_URL="postgresql://user:password@host:5432/database"

# NextAuth
AUTH_SECRET="your-secret-key"
AUTH_URL="http://localhost:3080"

# Google OAuth (for Social Login)
GOOGLE_CLIENT_ID="your-google-client-id"
GOOGLE_CLIENT_SECRET="your-google-client-secret"
GOOGLE_ANDROID_CLIENT_ID="your-android-client-id"

# Optional: the old shared starting password. It is refused at sign-in, never given to an account
DEFAULT_EMPLOYEE_PASSWORD=""

# AI Chatbot (at least one required for chatbot feature)
# CPF-submission PDFs are read by rule; the fallback reader uses the Claude subscription OAuth token
# (`claude setup-token`) stored as CLAUDE_API_KEY in Settings → Credentials —
# not on a pay-as-you-go API key.
GOOGLE_GENERATIVE_AI_API_KEY=""
OPENAI_API_KEY=""
ANTHROPIC_API_KEY=""

# App
NEXT_PUBLIC_APP_URL="http://localhost:3080"


# Development (skip auth for quick testing)
SKIP_AUTH="false"
```

### Database Setup

```bash
npx prisma db push
npx tsx scripts/import-staff.ts
```

### Run Development Server

```bash
npm run dev
```

Open [http://localhost:3080](http://localhost:3080) (the dev server is pinned to port 3080)

---

## Testing

### Unit Tests

```bash
npm run test
```

### E2E Tests (Playwright)

48 end-to-end tests across 10 files covering auth, RBAC, dashboard, leave (full/half-day/MC), expenses, calendar CRUD, payroll, employees, settings, and view toggle. All write tests self-clean (cancel/delete created data).

```bash
# Run all e2e tests against local dev server (auto-starts npm run dev)
npx playwright test

# Run all e2e tests against production
TEST_ENV=production npx playwright test

# Run a specific test file
npx playwright test e2e/01-auth.spec.ts
```

| Test File | Tests | Coverage |
|-----------|-------|----------|
| `01-auth.spec.ts` | 8 | Login (admin/staff/wrong pw/non-existent), Google OAuth button, RBAC nav |
| `02-dashboard.spec.ts` | 6 | Admin/staff stats, view toggle, Settings visibility |
| `03-leave-request.spec.ts` | 5 | 1-day, 2-day, half-day AM, MC leave + balance cards |
| `04-leave-actions.spec.ts` | 4 | Edit, cancel, admin approve+reset, admin reject+reset |
| `05-expense-submit.spec.ts` | 3 | Submit expense, stats display, future date block |
| `06-expense-actions.spec.ts` | 4 | Edit, cancel, admin approve+reset, admin reject+reset |
| `07-calendar.spec.ts` | 7 | Month view, navigation, legend, CRUD (create/edit/delete), staff access |
| `08-payroll.spec.ts` | 4 | Admin generate page, payroll list, staff view, staff RBAC block |
| `09-employees.spec.ts` | 4 | Employee directory, detail page, admin/staff profile |
| `10-settings.spec.ts` | 3 | Admin access, staff RBAC block, company name field |

### Utility Scripts

```bash
# Verify database state (read-only, safe for production)
npx dotenv-cli -e .env.local -- npx tsx scripts/verify-db.ts

# App Review demo login for the native apps (no sample records unless --with-samples)
npx tsx scripts/create-demo-employee.ts
```

> **Note:** Prisma doesn't auto-load `.env.local` on Windows — use the `dotenv-cli -e .env.local --` prefix for scripts.

---

## Project Structure

```
tertiary-hrms/
├── prisma/
│   ├── schema.prisma              # Database schema
│   └── seed.ts                    # Seed data with test accounts
├── e2e/
│   ├── helpers.ts                 # Login/logout, date utils, view toggle helpers
│   ├── 01-auth.spec.ts            # Auth + RBAC tests
│   ├── 02-dashboard.spec.ts       # Dashboard + view toggle tests
│   ├── 03-leave-request.spec.ts   # Leave request flows (full/half-day/MC)
│   ├── 04-leave-actions.spec.ts   # Leave edit, cancel, approve, reject, reset
│   ├── 05-expense-submit.spec.ts  # Expense submit + validation
│   ├── 06-expense-actions.spec.ts # Expense edit, cancel, approve, reject, reset
│   ├── 07-calendar.spec.ts        # Calendar view + CRUD + privacy
│   ├── 08-payroll.spec.ts         # Payroll view + RBAC
│   ├── 09-employees.spec.ts       # Employee directory + profile
│   └── 10-settings.spec.ts        # Company settings + RBAC
├── scripts/
│   ├── trainers/                  # Trainer export (Mac) / import / ACTA folder rename tools
│   ├── create-demo-employee.ts    # App Review demo login for the native apps
│   ├── create-drive-folders.ts    # One-time Google Drive folder setup (+ share-drive-folders.ts)
│   ├── import-staff.ts            # Import staff from Excel
│   ├── seed-company-settings.ts   # Seed the CompanySettings row
│   ├── seed-sops.ts               # Load the TPQA SOPs into the Sop table
│   ├── verify-db.ts               # Read-only database verification
│   └── year-end-rollover.ts       # Year-end leave rollover
├── src/
│   ├── app/
│   │   ├── (auth)/                # Login page
│   │   ├── privacy-policy/        # Public privacy policy (no auth)
│   │   ├── (dashboard)/           # Protected dashboard pages
│   │   │   ├── dashboard/         # Main dashboard
│   │   │   ├── employees/         # Employee directory + profiles
│   │   │   ├── leave/             # Leave management + request + edit
│   │   │   ├── expenses/          # Expense claims + submit + edit
│   │   │   ├── payroll/           # Payroll + generation + Excel upload
│   │   │   ├── calendar/          # Calendar view + day detail + add/edit
│   │   │   ├── attendance/        # Web clock in / out + monthly history; overview/ = admin intern attendance
│   │   │   ├── timesheet/         # Weekly OT timesheet + admin overview
│   │   │   ├── time-off/          # Partial-day time off requests + approvals
│   │   │   ├── sop/               # Standard operating procedures
│   │   │   ├── settings/          # System settings (admin only)
│   │   │   └── pending-setup/     # OAuth user pending setup page
│   │   └── api/                   # API routes
│   │       ├── auth/              # NextAuth endpoints
│   │       ├── employees/         # Employee CRUD
│   │       ├── leave/             # Leave request + approval
│   │       ├── expenses/          # Expense claim + approval
│   │       ├── payroll/           # Payroll generation + Excel upload
│   │       ├── attendance/        # Clock in/out punches, history, admin summary
│   │       ├── timesheet/         # Weekly OT timesheet
│   │       ├── time-off/          # Time off requests + approval
│   │       ├── mobile/            # Read-only JSON API for the native apps
│   │       ├── agent/             # Bearer-key API for external AI agents (monthly leave/MC summary)
│   │       ├── upload/            # File uploads
│   │       ├── settings/          # Settings API
│   │       ├── cron/              # Scheduled tasks
│   │       └── chat/              # AI chatbot
│   ├── components/
│   │   ├── ui/                    # shadcn/ui components
│   │   ├── layout/                # Sidebar, Header, MobileNav
│   │   ├── chat/                  # AI chatbot widget
│   │   ├── dashboard/             # Stats, Quick Actions, View Toggle
│   │   ├── staff/                 # Employee list components
│   │   ├── employees/             # Employee edit forms
│   │   ├── leave/                 # Leave list + request form
│   │   ├── payroll/               # Payroll list components
│   │   ├── expenses/              # Expense list + submit form
│   │   └── settings/              # Settings components
│   ├── lib/
│   │   ├── auth.ts                # NextAuth config (credentials + Google)
│   │   ├── prisma.ts              # Prisma client
│   │   ├── cpf-calculator.ts      # Singapore CPF calculations (decimal.js)
│   │   ├── utils.ts               # Formatting, leave proration, helpers
│   │   ├── view-mode.ts           # Admin/Staff view toggle
│   │   ├── company-settings.ts    # Helper to load CompanySettings branding
│   │   └── validations/           # Zod schemas
│   └── middleware.ts              # Auth guard + needsSetup redirect
└── public/
    ├── manifest.json              # PWA manifest
    ├── sw.js                      # Service worker
    └── icons/                     # App icons
```

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm run start` | Start production server |
| `npm run lint` | Run ESLint |
| `npm run test` | Run Vitest unit tests |
| `npm run test:watch` | Run tests in watch mode |
| `npx playwright test` | Run e2e tests (local dev server) |
| `TEST_ENV=production npx playwright test` | Run e2e tests against production |
| `npm run db:push` | Push Prisma schema to database |
| `npm run db:seed` | Seed database with sample data |

---

## Deployment

### Web (Coolify — Self-Hosted)

Deployed on Coolify with Traefik reverse proxy at [https://hrms.tertiaryinfotech.com](https://hrms.tertiaryinfotech.com). Auto-deploys on `git push` to `main`. Database is PostgreSQL on Coolify.

**Schema changes** are not applied by the build — run `npm run db:push` against the production database when a deploy includes a Prisma schema change.

#### Redeploying after a failed deploy

Coolify keeps the previous version running when a deploy fails, so the live site is never taken down by a bad build.

- **Retry from the Coolify UI**: open the application → **Actions** (top right) → **Redeploy**. **Restart** only restarts the current container without rebuilding.
- **Retry from git**: any new push to `main` fires the deploy webhook again.
- **`git ls-remote` / `git clone` fails with "Failed to connect to github.com port 443"** in the first two minutes of the log: the Coolify server could not reach GitHub. This is an upstream network outage, not a code problem — nothing in the repo needs changing. Wait a few minutes and redeploy. To confirm it has cleared, SSH to the server and run the same check the deploy runs, inside the helper image on the `coolify` Docker network:

  ```bash
  docker run --rm --network coolify coollabsio/coolify-helper:1.0.16 \
    bash -c "git ls-remote https://github.com/alfredang/tertiary-hrms refs/heads/main"
  ```

  It should print the `main` commit SHA within a second or two.

---

## Links

- **Live (Coolify)**: [https://hrms.tertiaryinfotech.com](https://hrms.tertiaryinfotech.com)
- **Documentation**: [https://alfredang.github.io/tertiary-hrms/](https://alfredang.github.io/tertiary-hrms/)
- **Repository**: [https://github.com/alfredang/tertiary-hrms](https://github.com/alfredang/tertiary-hrms)

---

## License

This project is proprietary software developed for Tertiary Infotech Academy Pte Ltd.

## Support

For support, please contact the IT department or [raise an issue](https://github.com/alfredang/tertiary-hrms/issues).
