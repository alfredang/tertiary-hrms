-- Dates covered by each bank statement file in Drive (Alfred, 17 Dec 2026). Additive only.
CREATE TABLE IF NOT EXISTS "BankStatementFile" (
  "driveFileId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "periodStart" DATE,
  "periodEnd" DATE,
  "transactions" INTEGER NOT NULL DEFAULT 0,
  "parseError" TEXT,
  "parsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BankStatementFile_pkey" PRIMARY KEY ("driveFileId")
);
