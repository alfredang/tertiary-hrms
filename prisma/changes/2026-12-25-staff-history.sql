-- Staff History: pay raises, job, status and probation changes of a person (Alfred, 25 Dec 2026).
-- Additive only.
CREATE TABLE IF NOT EXISTS "StaffHistory" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "date" DATE NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "detail" TEXT,
  "amountFrom" DECIMAL(10,2),
  "amountTo" DECIMAL(10,2),
  "source" TEXT NOT NULL DEFAULT 'MANUAL',
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StaffHistory_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "StaffHistory_employeeId_date_idx" ON "StaffHistory"("employeeId", "date");
