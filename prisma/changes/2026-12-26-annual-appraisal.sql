-- Annual appraisal: cycles and one row per person (Alfred, 26 Dec 2026).
-- Additive only.
-- CreateTable
CREATE TABLE IF NOT EXISTS "AppraisalCycle" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "periodStart" DATE NOT NULL,
    "periodEnd" DATE NOT NULL,
    "scoreDue" DATE NOT NULL,
    "staffDue" DATE NOT NULL,
    "closeDue" DATE NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "template" JSONB NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "launchedAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "AppraisalCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "Appraisal" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "reviewerId" TEXT NOT NULL,
    "jobTitle" TEXT,
    "department" TEXT,
    "rubric" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'MANAGER_REVIEW',
    "stageSince" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "formSentAt" TIMESTAMP(3),
    "remindedAt" TIMESTAMP(3),
    "goals" JSONB NOT NULL DEFAULT '[]',
    "review" JSONB,
    "feedback" JSONB,
    "jobScore" DECIMAL(4,2),
    "attitudeScore" DECIMAL(4,2),
    "initiativeScore" DECIMAL(4,2),
    "goalScore" DECIMAL(4,2),
    "overallScore" DECIMAL(4,2),
    "rating" INTEGER,
    "managerSignature" TEXT,
    "managerSignedAt" TIMESTAMP(3),
    "managerSignedVia" TEXT,
    "staffSignature" TEXT,
    "staffSignedAt" TIMESTAMP(3),
    "staffSignedVia" TEXT,
    "contentHash" TEXT,
    "closingNote" TEXT,
    "completedAt" TIMESTAMP(3),
    "pdfEmailedAt" TIMESTAMP(3),
    "recommendations" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recommendationNote" TEXT,
    "proposedIncrement" DECIMAL(10,2),
    "proposedBonus" DECIMAL(10,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Appraisal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "AppraisalCycle_year_key" ON "AppraisalCycle"("year");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appraisal_employeeId_idx" ON "Appraisal"("employeeId");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Appraisal_reviewerId_idx" ON "Appraisal"("reviewerId");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "Appraisal_cycleId_employeeId_key" ON "Appraisal"("cycleId", "employeeId");

-- AddForeignKey
ALTER TABLE "Appraisal" ADD CONSTRAINT "Appraisal_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "AppraisalCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

