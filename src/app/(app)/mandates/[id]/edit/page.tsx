import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, canViewMandate } from "@/lib/permissions";
import { PermissionDeniedState } from "@/components/shell/states";
import { MandateForm } from "../../mandate-form";
import { updateMandateAction } from "../../actions";

export default async function EditMandatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  if (!(await canViewMandate(user, id))) return <PermissionDeniedState description="This mandate is highly confidential and you are not assigned to it." />;

  const [mandate, people, users] = await Promise.all([
    prisma.mandate.findFirst({
      where: { id, workspaceId: user.workspaceId },
      include: {
        hiringOrganization: { select: { name: true } },
        portfolioCompany: { select: { name: true } },
        tags: { select: { tagId: true } },
        criteria: { orderBy: { position: "asc" }, select: { title: true } },
      },
    }),
    prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: { lastName: "asc" } }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  if (!mandate) notFound();

  const boundAction = updateMandateAction.bind(null, mandate.id);

  return (
    <div>
      <MandateForm
        action={boundAction}
        people={people}
        users={users}
        currentUserId={user.id}
        submitLabel="Save changes"
        presetOrganizationId={mandate.hiringOrganizationId}
        presetOrganizationName={mandate.hiringOrganization.name}
        presetPortfolioCompanyId={mandate.portfolioCompanyId ?? undefined}
        presetPortfolioCompanyName={mandate.portfolioCompany?.name}
        lockedClientReason={mandate.sourceOpportunityId ? "Set when the opportunity was won" : undefined}
        defaultValues={{
          title: mandate.title,
          hiringOrganizationId: mandate.hiringOrganizationId,
          portfolioCompanyId: mandate.portfolioCompanyId ?? "",
          priority: mandate.priority,
          confidentiality: mandate.confidentiality,
          ownerId: mandate.ownerId,
          source: mandate.source ?? "",
          hiringManagerPersonId: mandate.hiringManagerPersonId ?? "",
          internalTalentPersonId: mandate.internalTalentPersonId ?? "",
          seniority: mandate.seniority ?? "",
          employmentType: mandate.employmentType,
          city: mandate.city ?? "",
          countryCode: mandate.countryCode ?? "",
          workArrangement: mandate.workArrangement ?? "",
          roleSummary: mandate.roleSummary ?? "",
          businessContext: mandate.businessContext ?? "",
          requiredExperience: mandate.requiredExperience ?? "",
          preferredExperience: mandate.preferredExperience ?? "",
          minBaseAmount: mandate.minBaseAmount?.toString() ?? "",
          maxBaseAmount: mandate.maxBaseAmount?.toString() ?? "",
          baseCurrency: mandate.baseCurrency ?? "GBP",
          bonusInformation: mandate.bonusInformation ?? "",
          equityInformation: mandate.equityInformation ?? "",
          engagementModel: mandate.engagementModel,
          feeType: mandate.feeType,
          feePercentage: mandate.feePercentage?.toString() ?? "",
          paymentTermsDays: mandate.paymentTermsDays ?? "",
          termsSignedDate: mandate.termsSignedDate?.toISOString().slice(0, 10) ?? "",
          targetShortlistDate: mandate.targetShortlistDate?.toISOString().slice(0, 10) ?? "",
          targetCompletionDate: mandate.targetCompletionDate?.toISOString().slice(0, 10) ?? "",
          tagIds: mandate.tags.map((t) => t.tagId),
          criteriaTitles: mandate.criteria.map((c) => c.title),
        }}
      />
    </div>
  );
}
