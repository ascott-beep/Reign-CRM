-- Round 11 A5 fix: A5's first migration only matched EmploymentHistory rows
-- that already existed with free text that happened to match an org's name.
-- Some people, Nadia Hassan among them, were never given an EmploymentHistory
-- row at all -- they were only ever linked to their employer through the
-- lighter-weight Person.currentOrganizationOverrideId + headlineOverride
-- pair (set, for instance, from the opportunity/mandate contact pickers),
-- which several other pages (People list, mandate/people records, Ask AI)
-- already treat as an equally valid "current employer", but the
-- organisation record's own Leadership tab never looked at. Rather than
-- teach that one query about a second source of truth, this creates the
-- EmploymentHistory row these people were missing, from data they already
-- have -- so every page that reads "current employer" from EmploymentHistory
-- agrees, not just this one. jobTitle is parsed the same way
-- headlineOverride is read everywhere else in this codebase (its text
-- before the first comma, e.g. "Chief Executive Officer, Stonebridge Travel
-- Group" -> "Chief Executive Officer"); falls back to a plain label on the
-- rare row with an override org but no headline text at all. Only ever
-- inserts for a person who has no current EmploymentHistory row of any kind
-- yet (by organizationId or by employerNameFallback), so it can't create a
-- duplicate, and it's safe to run more than once.
INSERT INTO "EmploymentHistory" (id, "personId", "organizationId", "jobTitle", "isCurrent", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  p.id,
  p."currentOrganizationOverrideId",
  COALESCE(NULLIF(trim(split_part(p."headlineOverride", ',', 1)), ''), 'Current role'),
  true,
  now(),
  now()
FROM "Person" p
WHERE p."currentOrganizationOverrideId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "EmploymentHistory" eh
    WHERE eh."personId" = p.id
      AND eh."isCurrent" = true
  );
