-- Round 11 Pack B item 6: "Who are they" drops Other -- any person of type
-- Other becomes a Client Contact (the only place PersonType.OTHER is ever
-- written is alongside personCategory = 'OTHER', so the two are moved
-- together), then the now-unused value is removed from the enum (Postgres
-- can't drop enum values directly, so the column is recreated against a
-- smaller enum).

UPDATE "Person"
SET "personTypes" = array_replace("personTypes", 'OTHER'::"PersonType", 'CLIENT_CONTACT'::"PersonType")
WHERE 'OTHER' = ANY("personTypes");

UPDATE "Person" SET "personCategory" = 'CLIENT_CONTACT' WHERE "personCategory" = 'OTHER';

CREATE TYPE "PersonCategory_new" AS ENUM ('CANDIDATE', 'CLIENT_CONTACT');

ALTER TABLE "Person"
  ALTER COLUMN "personCategory" TYPE "PersonCategory_new"
  USING ("personCategory"::text::"PersonCategory_new");

DROP TYPE "PersonCategory";
ALTER TYPE "PersonCategory_new" RENAME TO "PersonCategory";
