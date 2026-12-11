-- AlterTable
ALTER TABLE "Task" ADD COLUMN     "archiveReason" TEXT,
ADD COLUMN     "archivedById" TEXT;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_archivedById_fkey" FOREIGN KEY ("archivedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
