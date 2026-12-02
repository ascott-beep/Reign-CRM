import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { canUndoJob } from "@/lib/import/undo";
import { ImportWizard } from "./import-wizard";
import type { RecentImportRow } from "./recent-imports";

export const metadata = { title: "Import" };

export default async function ImportPage() {
  const user = await requireUser();

  const jobs = await prisma.importJob.findMany({
    where: { workspaceId: user.workspaceId, status: "COMPLETED" },
    include: { createdBy: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const recentImports: RecentImportRow[] = jobs.map((job) => ({
    id: job.id,
    entityType: job.entityType,
    originalFilename: job.originalFilename,
    successRows: job.successRows,
    createdAt: job.createdAt.toISOString(),
    createdByName: job.createdBy.firstName,
    canUndo: canUndoJob(job, user),
    undone: Boolean(job.undoneAt),
  }));

  return (
    <div className="max-w-5xl">
      <ImportWizard recentImports={recentImports} />
    </div>
  );
}
