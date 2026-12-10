-- Round 11 A5: link existing people to their organisation, not just new
-- saves. A person's current employer can be stored as free text
-- (employerNameFallback) instead of a link to the CRM's own Organization
-- record, which is what made the Leadership tab say "No people linked"
-- even for people who do work there (e.g. Nadia Hassan at Stonebridge
-- Travel Group). This sets organizationId wherever the free text matches
-- an organisation's name exactly, once trimmed and compared without
-- regard to case, within the same workspace -- it only ever fills in a
-- currently-null organizationId, so it can't relink anyone who is already
-- matched, and it never touches employerNameFallback itself, so the
-- original text is kept either way. Safe to run more than once.
UPDATE "EmploymentHistory" eh
SET "organizationId" = o.id
FROM "Organization" o, "Person" p
WHERE eh."personId" = p.id
  AND eh."organizationId" IS NULL
  AND eh."employerNameFallback" IS NOT NULL
  AND o."workspaceId" = p."workspaceId"
  AND lower(trim(eh."employerNameFallback")) = lower(trim(o.name));
