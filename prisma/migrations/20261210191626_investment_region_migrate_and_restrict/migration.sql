-- Round 11 Pack B item 4: Nordics moves to Rest of Europe, Middle East moves
-- to Outside Europe, then both old values are removed from the enum
-- (Postgres cannot drop enum values directly, so the column is recreated
-- against a new, smaller enum type).

UPDATE "Organization"
SET "investmentRegions" = (
  SELECT array_agg(
    (CASE r
      WHEN 'NORDICS' THEN 'REST_OF_EUROPE'
      WHEN 'MIDDLE_EAST' THEN 'OUTSIDE_EUROPE'
      ELSE r
    END)::"InvestmentRegion"
  )
  FROM unnest("investmentRegions") AS r
)
WHERE 'NORDICS' = ANY("investmentRegions") OR 'MIDDLE_EAST' = ANY("investmentRegions");

CREATE TYPE "InvestmentRegion_new" AS ENUM ('UNITED_KINGDOM', 'DACH', 'BENELUX', 'REST_OF_EUROPE', 'OUTSIDE_EUROPE');

ALTER TABLE "Organization"
  ALTER COLUMN "investmentRegions" TYPE "InvestmentRegion_new"[]
  USING ("investmentRegions"::text[]::"InvestmentRegion_new"[]);

DROP TYPE "InvestmentRegion";
ALTER TYPE "InvestmentRegion_new" RENAME TO "InvestmentRegion";
