-- CreateEnum
CREATE TYPE "OpportunityKind" AS ENUM ('COMPANY', 'ROLE');

-- CreateEnum
CREATE TYPE "CriterionPriority" AS ENUM ('ESSENTIAL', 'IMPORTANT', 'USEFUL');

-- DropIndex
DROP INDEX "Mandate_sourceOpportunityId_key";

-- AlterTable
ALTER TABLE "Mandate" ADD COLUMN     "reportsTo" TEXT;

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "briefJson" TEXT,
ADD COLUMN     "kind" "OpportunityKind" NOT NULL DEFAULT 'ROLE';

-- Round 11 Pack C (C2): a company opportunity has always meant one with no single role title.
UPDATE "Opportunity" SET "kind" = 'COMPANY' WHERE "potentialRoleTitle" IS NULL OR trim("potentialRoleTitle") = '';

-- CreateTable
CREATE TABLE "OpportunityRole" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "employmentType" "EmploymentType",
    "position" INTEGER NOT NULL,
    "mandateId" TEXT,
    "briefJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityRole_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityPractice" (
    "opportunityId" TEXT NOT NULL,
    "practiceAreaId" TEXT NOT NULL,

    CONSTRAINT "OpportunityPractice_pkey" PRIMARY KEY ("opportunityId","practiceAreaId")
);

-- CreateTable
CREATE TABLE "MandateCriterion" (
    "id" TEXT NOT NULL,
    "mandateId" TEXT,
    "opportunityId" TEXT,
    "opportunityRoleId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "priority" "CriterionPriority" NOT NULL,
    "position" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MandateCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CandidateCriterionScore" (
    "id" TEXT NOT NULL,
    "candidateProcessId" TEXT NOT NULL,
    "criterionId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "evidence" TEXT NOT NULL,
    "sourceActivityId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CandidateCriterionScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OpportunityRole_mandateId_key" ON "OpportunityRole"("mandateId");

-- CreateIndex
CREATE INDEX "OpportunityRole_opportunityId_idx" ON "OpportunityRole"("opportunityId");

-- CreateIndex
CREATE INDEX "MandateCriterion_mandateId_idx" ON "MandateCriterion"("mandateId");

-- CreateIndex
CREATE INDEX "MandateCriterion_opportunityId_idx" ON "MandateCriterion"("opportunityId");

-- CreateIndex
CREATE INDEX "MandateCriterion_opportunityRoleId_idx" ON "MandateCriterion"("opportunityRoleId");

-- CreateIndex
CREATE INDEX "CandidateCriterionScore_criterionId_idx" ON "CandidateCriterionScore"("criterionId");

-- CreateIndex
CREATE UNIQUE INDEX "CandidateCriterionScore_candidateProcessId_criterionId_key" ON "CandidateCriterionScore"("candidateProcessId", "criterionId");

-- AddForeignKey
ALTER TABLE "OpportunityRole" ADD CONSTRAINT "OpportunityRole_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityRole" ADD CONSTRAINT "OpportunityRole_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "Mandate"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityPractice" ADD CONSTRAINT "OpportunityPractice_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityPractice" ADD CONSTRAINT "OpportunityPractice_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Round 11 Pack C (C2): practices become multi-select -- copy every existing single
-- practiceAreaId across. The old column stays on Opportunity (code stops reading/writing it).
INSERT INTO "OpportunityPractice" ("opportunityId", "practiceAreaId")
SELECT "id", "practiceAreaId" FROM "Opportunity" WHERE "practiceAreaId" IS NOT NULL
ON CONFLICT DO NOTHING;

-- AddForeignKey
ALTER TABLE "MandateCriterion" ADD CONSTRAINT "MandateCriterion_mandateId_fkey" FOREIGN KEY ("mandateId") REFERENCES "Mandate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MandateCriterion" ADD CONSTRAINT "MandateCriterion_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MandateCriterion" ADD CONSTRAINT "MandateCriterion_opportunityRoleId_fkey" FOREIGN KEY ("opportunityRoleId") REFERENCES "OpportunityRole"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Round 11 Pack C (C8): one MandateCriterion per non-empty line of the old free-text
-- assessmentCriteria, in order, priority IMPORTANT, description left empty for Adam or a
-- later brief call to fill in. The old column stays on Mandate (code stops reading/writing it).
INSERT INTO "MandateCriterion" ("id", "mandateId", "title", "description", "priority", "position", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  m."id",
  trim(line.value),
  '',
  'IMPORTANT',
  line.ordinality,
  now(),
  now()
FROM "Mandate" m
CROSS JOIN LATERAL unnest(string_to_array(m."assessmentCriteria", E'\n')) WITH ORDINALITY AS line(value, ordinality)
WHERE m."assessmentCriteria" IS NOT NULL AND trim(line.value) <> '';

-- AddForeignKey
ALTER TABLE "CandidateCriterionScore" ADD CONSTRAINT "CandidateCriterionScore_candidateProcessId_fkey" FOREIGN KEY ("candidateProcessId") REFERENCES "CandidateProcess"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CandidateCriterionScore" ADD CONSTRAINT "CandidateCriterionScore_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "MandateCriterion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
