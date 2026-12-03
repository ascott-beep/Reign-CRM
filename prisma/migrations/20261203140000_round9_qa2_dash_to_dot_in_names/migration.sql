-- Round 9 QA round 2 item 2: opportunity and mandate names/titles built before
-- the dash rule took effect still read "Company — Role" (em dash, or en dash
-- for rows typed with that character). The app now only ever builds these
-- with " · " (see resolveOpportunityName in opportunities/actions.ts and the
-- mandate title fallback in the convert-to-mandate action); this migration
-- just catches up the rows that predate that rule.
UPDATE "Opportunity" SET "name" = REPLACE(REPLACE("name", ' — ', ' · '), ' – ', ' · ')
WHERE "name" LIKE '% — %' OR "name" LIKE '% – %';

UPDATE "Mandate" SET "title" = REPLACE(REPLACE("title", ' — ', ' · '), ' – ', ' · ')
WHERE "title" LIKE '% — %' OR "title" LIKE '% – %';
