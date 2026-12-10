-- DropIndex
DROP INDEX "Activity_searchVector_idx";

-- DropIndex
DROP INDEX "IntelligenceItem_details_trgm_idx";

-- DropIndex
DROP INDEX "Person_headlineOverride_trgm_idx";

-- AlterTable
ALTER TABLE "Activity" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedAt" TIMESTAMP(3),
ADD COLUMN     "archivedById" TEXT;

-- AddForeignKey
ALTER TABLE "Activity" ADD CONSTRAINT "Activity_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
