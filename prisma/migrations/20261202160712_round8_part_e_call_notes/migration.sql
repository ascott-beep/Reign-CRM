-- Round 8 Part E "Call notes" -- additive only.

-- CreateEnum
CREATE TYPE "CallNoteDraftStatus" AS ENUM ('READING', 'READY', 'SAVED');

-- AlterEnum
ALTER TYPE "DocumentCategory" ADD VALUE 'CALL_TRANSCRIPT';

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "searchVector" tsvector,
ADD COLUMN     "transcriptDocumentId" TEXT,
ADD COLUMN     "transcriptText" TEXT;

-- CreateTable
CREATE TABLE "CallNoteDraft" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "status" "CallNoteDraftStatus" NOT NULL DEFAULT 'READING',
    "sourceFilename" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "transcriptText" TEXT NOT NULL,
    "withPersonIds" TEXT[],
    "personId" TEXT,
    "opportunityId" TEXT,
    "mandateId" TEXT,
    "summaryJson" TEXT,
    "suggestionsJson" TEXT,
    "isPreparedSummary" BOOLEAN NOT NULL DEFAULT false,
    "savedActivityId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CallNoteDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CallNoteDraft_savedActivityId_key" ON "CallNoteDraft"("savedActivityId");

-- CreateIndex
CREATE INDEX "CallNoteDraft_workspaceId_status_idx" ON "CallNoteDraft"("workspaceId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Activity_transcriptDocumentId_key" ON "Activity"("transcriptDocumentId");

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_transcriptDocumentId_fkey" FOREIGN KEY ("transcriptDocumentId") REFERENCES "Document"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Full-text search over a call's summary + transcript text (brief, "Data
-- (suggested)": "tsvector over summary and transcript"). Prisma can't model
-- tsvector or a GIN index, so both are hand-written here; the schema's
-- `searchVector Unsupported("tsvector")?` field just tells `migrate dev`
-- the column is deliberate so it never proposes dropping it.
--
-- Chose a trigger over maintaining this column from application code: a
-- Review page or Timeline edit to `summary` is just a normal Prisma
-- `activity.update(...)` call in several different places (save, edit
-- summary, undo), and a trigger means none of those call sites can forget to
-- keep the index in sync -- Postgres does it unconditionally, for every
-- write, including ones this round didn't anticipate.
CREATE OR REPLACE FUNCTION activity_search_vector_update() RETURNS trigger AS $$
BEGIN
  NEW."searchVector" := to_tsvector('english', coalesce(NEW."summary", '') || ' ' || coalesce(NEW."transcriptText", ''));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER activity_search_vector_trigger
BEFORE INSERT OR UPDATE OF "summary", "transcriptText" ON "Activity"
FOR EACH ROW EXECUTE FUNCTION activity_search_vector_update();

CREATE INDEX "Activity_searchVector_idx" ON "Activity" USING GIN ("searchVector");

-- Backfill existing rows (the trigger only fires on a future insert/update of these columns).
UPDATE "Activity" SET "summary" = "summary";
