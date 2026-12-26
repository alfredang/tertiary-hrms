# Annual Appraisal rules (`/appraisals`, Alfred, 26 Dec 2026)

Applies to `src/lib/appraisal*.ts`, `src/app/(dashboard)/appraisals/**`, `src/app/api/appraisals/**`,
`src/app/sign/appraisal/**`, `src/components/appraisals/**`.

- **Steps, in this order**: appraiser scores and signs → staff member reviews, adds feedback and signs → appraiser signs
  off → PDF emailed To the staff member, **Cc the appraiser only**. No self-appraisal. Statuses
  `MANAGER_REVIEW → STAFF_REVIEW → SIGN_OFF → COMPLETED`; who may do what and when is `ACTIONS` in `src/lib/appraisal.ts`.
  The appraiser can take it back before sign-off: both signatures are cleared.
- **Appraisers** (`appraiserIdFor()`): Dr Alfred Ang for Deepa, Danny, Jyoti, Marcus and Ang See Siang; Tan Soik Ching for the rest.
  A director can change one person's appraiser. Every staff member takes part, also on probation; never interns, the directors or part-time staff (`employmentType` `PART_TIME`; Alfred, 26 Dec 2026).
- **Scores**: every item 1 to 10 or N/A, a reason for 4 or below and 9 or above. The overall score is out of 10, two decimals:
  weighted average of the sections (job responsibilities 50, attitude 20, initiatives 15, goals 15; a section with nothing to
  score is left out and the others make up 100). Work it out with `appraisalScores()` only.
- **Rubric** (`appraisal-rubric.ts`): one line per `Employee.jobResponsibilities`, then attitude and initiatives, five
  described levels each. "Write with Claude" is optional, sends the job title and responsibilities only (no name), and a
  director saves it.
- **Signing**: draw or type on the page, or scan the QR code (`/sign/appraisal/<token>`: 15 minutes, once, void after any
  change to the form). Nobody signs for someone else. `contentHash` is printed on the PDF.
- **Schedule**: 08:30 roll-up (`appraisalRollup()`), first working day after New Year, made up until 7 Jan (`formsDay()`,
  `formsWindow()`; that file has no imports because the sidebar loads it). It starts last year's appraisal by itself, or the
  one a director prepared. Reminders from 3 days before a due date, then every 7 days. A failed email is tried again the next morning.
- **Sending some forms early**: `launchCycle(id, by, only)` emails just those appraisals; the rest are held
  (`stageSince` = forms day, which `sendForms()` waits for) and go with that morning's run.
- **Privacy**: the staff member sees no scores before the appraiser signs, and never the private note or the
  recommendation (`appraisalView()`; the PDF is built from that view). The appraiser sees the feedback once it is signed.
  Emails never carry a score.
- **Never writes pay**: recommendation, increment and bonus are a note for the directors (role ADMIN). `appraisal.test.ts` checks it.
- Tables `AppraisalCycle`, `Appraisal` (no relation on `Employee`; SQL `prisma/changes/2026-12-26-annual-appraisal.sql`).
  Completion is recorded in Staff History. Web only.
