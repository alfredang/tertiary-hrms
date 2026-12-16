-- Job responsibilities on a person, one line per bullet (Alfred, 17 Dec 2026). Additive only.
ALTER TABLE "Employee" ADD COLUMN IF NOT EXISTS "jobResponsibilities" TEXT[] DEFAULT ARRAY[]::TEXT[];
