-- Round 11 Pack B item 4: add the two new investment regions. These must
-- land in their own migration (committed separately from the migration
-- below) because Postgres will not let a transaction use an enum value it
-- just added with ALTER TYPE ... ADD VALUE.
ALTER TYPE "InvestmentRegion" ADD VALUE 'REST_OF_EUROPE';
ALTER TYPE "InvestmentRegion" ADD VALUE 'OUTSIDE_EUROPE';
