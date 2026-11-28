import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { practiceFromAreaName } from "@/lib/practices";
import { OrganizationForm } from "../../organization-form";
import { updateOrganizationAction } from "../../actions";

export default async function EditOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [org, users, ownershipTypes, sectors, investorStrategies] = await Promise.all([
    prisma.organization.findFirst({
      where: { id, workspaceId: user.workspaceId },
      include: {
        sectors: true,
        investorStrategies: true,
        hiringPracticeAreas: { include: { practiceArea: true } },
        relationshipsAsTarget: { where: { archivedAt: null, type: { in: ["CURRENT_INVESTOR_IN", "CO_INVESTOR_WITH"] } }, include: { sourceOrganization: true } },
      },
    }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    prisma.ownershipType.findMany({ where: { workspaceId: user.workspaceId, active: true }, orderBy: { displayOrder: "asc" } }),
    prisma.sector.findMany({ where: { workspaceId: user.workspaceId, active: true }, orderBy: { displayOrder: "asc" } }),
    prisma.investorStrategy.findMany({ where: { workspaceId: user.workspaceId, active: true }, orderBy: { displayOrder: "asc" } }),
  ]);
  if (!org) notFound();

  const boundAction = updateOrganizationAction.bind(null, org.id);

  // Round 6 Part C (O3, O4) -- "Owned by" is the lead investor relationship
  // (isLeadInvestor true), every other CURRENT_INVESTOR_IN/CO_INVESTOR_WITH
  // row is a co-investor; both directions need to round-trip on edit.
  const ownedByRel = org.relationshipsAsTarget.find((r) => r.type === "CURRENT_INVESTOR_IN");
  const coInvestorRels = org.relationshipsAsTarget.filter((r) => r.type === "CO_INVESTOR_WITH");

  const hiringPracticeAreaIds = org.hiringPracticeAreas
    .map((h) => practiceFromAreaName(h.practiceArea.name))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <div>
      <OrganizationForm
        action={boundAction}
        users={users}
        ownershipTypes={ownershipTypes}
        sectors={sectors}
        investorStrategies={investorStrategies}
        submitLabel="Save changes"
        defaultValues={{
          name: org.name,
          type: org.type,
          status: org.status,
          website: org.website ?? "",
          linkedinUrl: org.linkedinUrl ?? "",
          hqCity: org.hqCity ?? "",
          hqRegion: org.hqRegion ?? "",
          hqCountryCode: org.hqCountryCode ?? "",
          employeeCountMin: org.employeeCountMin ?? "",
          employeeCountMax: org.employeeCountMax ?? "",
          description: org.description ?? "",
          internalSummary: org.internalSummary ?? "",
          accountPriority: org.accountPriority,
          relationshipOwnerId: org.relationshipOwnerId ?? "",
          source: org.source ?? "",
          sourceUrl: org.sourceUrl ?? "",
          ownershipTypeId: org.ownershipTypeId ?? "",
          sectorIds: org.sectors.map((s) => s.sectorId),
          fundVintageOrCurrentFundName: org.fundVintageOrCurrentFundName ?? "",
          aumAmount: org.aumAmount ?? "",
          aumCurrency: org.aumCurrency ?? "GBP",
          portfolioClassification: org.portfolioClassification ?? "",
          businessModelSummary: org.businessModelSummary ?? "",
          investmentThesisSummary: org.investmentThesisSummary ?? "",

          // Round 6 Part C (O3) — fund-only fields the create flow already saved,
          // that the edit form never loaded back.
          countriesOfOperation: org.countriesOfOperation,
          investmentRegions: org.investmentRegions,
          investorStrategyIds: org.investorStrategies.map((s) => s.strategyId),
          hiringPracticeAreaIds,
          currentFundName: org.currentFundName ?? "",
          fundSizeAmount: org.fundSizeAmount ?? "",
          fundSizeCurrency: org.fundSizeCurrency ?? "GBP",
          fundVintageYear: org.fundVintageYear ?? "",
          typicalMinEquityChequeAmount: org.typicalMinEquityChequeAmount ?? "",
          typicalMinEquityChequeCurrency: org.typicalMinEquityChequeCurrency ?? "GBP",
          typicalMaxEquityChequeAmount: org.typicalMaxEquityChequeAmount ?? "",
          typicalMaxEquityChequeCurrency: org.typicalMaxEquityChequeCurrency ?? "GBP",

          // Round 6 Part C (O4) — portfolio-company-only fields, same gap.
          ebitdaAmount: org.ebitdaAmount ?? "",
          ebitdaCurrency: org.ebitdaCurrency ?? "GBP",
          revenueAmount: org.revenueAmount ?? "",
          revenueCurrency: org.revenueCurrency ?? "GBP",
          likelyExitWindow: org.likelyExitWindow ?? "",
          ownedByOrganizationId: ownedByRel?.sourceOrganizationId ?? "",
          ownedByOrganizationName: ownedByRel?.sourceOrganization.name ?? "",
          fundVehicleName: ownedByRel?.fundVehicleName ?? "",
          dealType: ownedByRel?.dealType ?? "",
          ownershipLevel: ownedByRel?.ownershipLevel ?? "",
          investedDate: ownedByRel?.investmentDate ? ownedByRel.investmentDate.toISOString().slice(0, 10) : "",
          coInvestorOrganizationIds: coInvestorRels.map((r) => r.sourceOrganizationId),
        }}
      />
    </div>
  );
}
