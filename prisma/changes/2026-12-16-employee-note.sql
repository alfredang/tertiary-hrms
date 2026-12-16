-- Admin-only notes on a person (Alfred, 16 Dec 2026). Additive only.
CREATE TABLE IF NOT EXISTS "EmployeeNote" (
  "id" TEXT NOT NULL,
  "employeeId" TEXT NOT NULL,
  "text" TEXT NOT NULL,
  "createdBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "doneAt" TIMESTAMP(3),
  "doneBy" TEXT,
  CONSTRAINT "EmployeeNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "EmployeeNote_employeeId_createdAt_idx" ON "EmployeeNote"("employeeId", "createdAt");
