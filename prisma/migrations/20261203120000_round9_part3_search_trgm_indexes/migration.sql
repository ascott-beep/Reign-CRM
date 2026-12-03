-- Round 9 bug 13: quick search's own OR clauses also match Person.headlineOverride
-- and IntelligenceItem.details, which the earlier trigram-index migration
-- (20260804145900_trigram_indexes) didn't cover -- those two ILIKE '%...%' lookups
-- were doing a sequential scan.
CREATE INDEX IF NOT EXISTS "Person_headlineOverride_trgm_idx" ON "Person" USING GIN ("headlineOverride" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "IntelligenceItem_details_trgm_idx" ON "IntelligenceItem" USING GIN ("details" gin_trgm_ops);
