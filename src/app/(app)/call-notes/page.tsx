import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { CallNotesBatchClient } from "./batch-client";
import type { BatchRow } from "./batch-actions";

export default async function CallNotesBatchPage() {
  const user = await requireUser();

  const drafts = await prisma.callNoteDraft.findMany({ where: { workspaceId: user.workspaceId }, orderBy: { createdAt: "desc" }, take: 50 });
  const personIds = [...new Set(drafts.map((d) => d.personId).filter((id): id is string => Boolean(id)))];
  const people = personIds.length > 0 ? await prisma.person.findMany({ where: { id: { in: personIds } }, select: { id: true, firstName: true, lastName: true } }) : [];
  const peopleById = new Map(people.map((p) => [p.id, p]));

  const allPeople = await prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 500 });

  const rows: BatchRow[] = drafts.map((d) => {
    const rowsJson = d.suggestionsJson ? JSON.parse(d.suggestionsJson) : [];
    const person = d.personId ? peopleById.get(d.personId) : null;
    return {
      id: d.id,
      filename: d.sourceFilename ?? "Call",
      status: d.status,
      matchedPersonId: d.personId,
      matchedPersonName: person ? `${person.firstName} ${person.lastName}` : null,
      matchedOrgName: null,
      updatesCount: rowsJson.filter((r: { group: string }) => r.group === "update" || r.group === "brief").length,
      tasksCount: rowsJson.filter((r: { group: string }) => r.group === "task").length,
    };
  });

  return <CallNotesBatchClient initialRows={rows} allPeople={allPeople} aiConfigured={isAiConfigured()} />;
}
