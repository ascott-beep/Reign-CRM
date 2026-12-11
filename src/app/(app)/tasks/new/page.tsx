import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { NewTaskPageClient } from "./client";

type LinkParams = {
  organizationId?: string;
  personId?: string;
  opportunityId?: string;
  mandateId?: string;
  candidateProcessId?: string;
  intelligenceItemId?: string;
};

type TitleContext = { label: string; contactName?: string; orgName?: string };

/**
 * C5: resolves both the "Linked to" display text and the name(s) the New
 * task pop-up's title template reacts to -- a contact person for Call,
 * Email, Meeting and Follow up, an organisation for Research.
 */
async function resolveTitleContext(params: LinkParams): Promise<TitleContext | undefined> {
  if (params.organizationId) {
    const o = await prisma.organization.findUnique({ where: { id: params.organizationId }, select: { name: true } });
    return o ? { label: o.name, orgName: o.name } : undefined;
  }
  if (params.personId) {
    const p = await prisma.person.findUnique({ where: { id: params.personId }, select: { firstName: true, lastName: true } });
    if (!p) return undefined;
    const name = `${p.firstName} ${p.lastName}`;
    return { label: name, contactName: name };
  }
  if (params.opportunityId) {
    const o = await prisma.opportunity.findUnique({
      where: { id: params.opportunityId },
      select: { name: true, leadContactPerson: { select: { firstName: true, lastName: true } }, hiringOrganization: { select: { name: true } } },
    });
    if (!o) return undefined;
    return {
      label: o.name,
      contactName: o.leadContactPerson ? `${o.leadContactPerson.firstName} ${o.leadContactPerson.lastName}` : undefined,
      orgName: o.hiringOrganization.name,
    };
  }
  if (params.mandateId) {
    const m = await prisma.mandate.findUnique({
      where: { id: params.mandateId },
      select: { reference: true, title: true, hiringManagerPerson: { select: { firstName: true, lastName: true } }, hiringOrganization: { select: { name: true } } },
    });
    if (!m) return undefined;
    return {
      label: `${m.reference} · ${m.title}`,
      contactName: m.hiringManagerPerson ? `${m.hiringManagerPerson.firstName} ${m.hiringManagerPerson.lastName}` : undefined,
      orgName: m.hiringOrganization.name,
    };
  }
  if (params.candidateProcessId) {
    const cp = await prisma.candidateProcess.findUnique({
      where: { id: params.candidateProcessId },
      select: { candidatePerson: { select: { firstName: true, lastName: true } }, mandate: { select: { title: true } } },
    });
    if (!cp) return undefined;
    const name = `${cp.candidatePerson.firstName} ${cp.candidatePerson.lastName}`;
    return { label: `${name} · ${cp.mandate.title}`, contactName: name };
  }
  if (params.intelligenceItemId) {
    const i = await prisma.intelligenceItem.findUnique({ where: { id: params.intelligenceItemId }, select: { title: true } });
    return i ? { label: i.title, orgName: i.title } : undefined;
  }
  return undefined;
}

function backLinkFor(params: LinkParams): string {
  if (params.organizationId) return `/organisations/${params.organizationId}`;
  if (params.personId) return `/people/${params.personId}`;
  if (params.opportunityId) return `/opportunities/${params.opportunityId}`;
  if (params.mandateId) return `/mandates/${params.mandateId}`;
  if (params.intelligenceItemId) return `/intelligence/${params.intelligenceItemId}`;
  return "/tasks";
}

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<LinkParams> }) {
  const user = await requireUser();
  const params = await searchParams;
  const [users, titleContext] = await Promise.all([
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    resolveTitleContext(params),
  ]);

  return (
    <NewTaskPageClient
      users={users}
      currentUserId={user.id}
      linkContext={params}
      linkLabel={titleContext?.label ?? ""}
      titleContactName={titleContext?.contactName}
      titleOrgName={titleContext?.orgName}
      backHref={backLinkFor(params)}
    />
  );
}
