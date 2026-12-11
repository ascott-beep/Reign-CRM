-- Round 11 Pack C (C9): CandidateProcess.overallScore and the six fixed scores move from a
-- 1 to 5 scale to 1 to 10, so every existing value is doubled, keeping its meaning (an existing
-- 4 out of 5 now reads 8 out of 10). No schema change -- same Int columns, same nullability.
UPDATE "CandidateProcess"
SET
  "overallScore" = "overallScore" * 2,
  "functionalFitScore" = "functionalFitScore" * 2,
  "peExperienceScore" = "peExperienceScore" * 2,
  "sectorFitScore" = "sectorFitScore" * 2,
  "motivationScore" = "motivationScore" * 2,
  "compensationFitScore" = "compensationFitScore" * 2,
  "locationFitScore" = "locationFitScore" * 2
WHERE "overallScore" IS NOT NULL
   OR "functionalFitScore" IS NOT NULL
   OR "peExperienceScore" IS NOT NULL
   OR "sectorFitScore" IS NOT NULL
   OR "motivationScore" IS NOT NULL
   OR "compensationFitScore" IS NOT NULL
   OR "locationFitScore" IS NOT NULL;
