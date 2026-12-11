import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { MandateForm } from "../mandate-form";
import { createMandateAction } from "../actions";

export default async function NewMandatePage({ searchParams }: { searchParams: Promise<{ organizationId?: string }> }) {
  const user = await requireUser();
  const { organizationId } = await searchParams;
  const [presetOrganization, people, users] = await Promise.all([
    organizationId ? prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } }) : null,
    prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
  ]);

  return (
    <div>
      <MandateForm action={createMandateAction} people={people} users={users} currentUserId={user.id} presetOrganizationId={organizationId} presetOrganizationName={presetOrganization?.name} />
    </div>
  );
}
