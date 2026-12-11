-- AlterTable
ALTER TABLE "MailboxConnection" ADD COLUMN     "calendarLastErrorMessage" TEXT,
ADD COLUMN     "calendarStatus" "MailboxConnectionStatus" NOT NULL DEFAULT 'ACTIVE';
