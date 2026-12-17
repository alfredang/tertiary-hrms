-- Monthly payslip email (Alfred, 17 Dec 2026): when the payslip and month summary were emailed to the person.
ALTER TABLE "Payslip" ADD COLUMN IF NOT EXISTS "emailedAt" TIMESTAMP(3);
