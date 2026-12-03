import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { practiceFromAreaName } from "@/lib/practices";
import { PersonForm } from "../../person-form";
import { updatePersonAction } from "../../actions";

export default async function EditPersonPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [person, users, sectors] = await Promise.all([
    prisma.person.findFirst({
      where: { id, workspaceId: user.workspaceId },
      include: {
        currentOrganizationOverride: { select: { name: true } },
        practiceAreas: { include: { practiceArea: { select: { name: true } } } },
        candidateProfile: { include: { sectorExperience: true } },
        clientContactProfile: { include: { coveredPortfolioCompanies: true } },
      },
    }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    prisma.sector.findMany({ where: { workspaceId: user.workspaceId, active: true }, orderBy: { displayOrder: "asc" } }),
  ]);
  if (!person) notFound();

  const boundAction = updatePersonAction.bind(null, person.id);
  const candidateProfile = person.candidateProfile;
  const clientContactProfile = person.clientContactProfile;

  return (
    <div>
      <PersonForm
        action={boundAction}
        users={users}
        sectors={sectors}
        presetOrganizationName={person.currentOrganizationOverride?.name}
        personId={person.id}
        cancelHref={`/people/${person.id}`}
        submitLabel="Save changes"
        defaultValues={{
          firstName: person.firstName,
          lastName: person.lastName,
          preferredName: person.preferredName ?? "",
          pronouns: person.pronouns ?? "",
          primaryEmail: person.primaryEmail ?? "",
          secondaryEmail: person.secondaryEmail ?? "",
          primaryPhone: person.primaryPhone ?? "",
          linkedinUrl: person.linkedinUrl ?? "",
          city: person.city ?? "",
          region: person.region ?? "",
          countryCode: person.countryCode ?? "",
          personTypes: person.personTypes,
          personCategory: person.personCategory ?? "",
          relationshipStatus: person.relationshipStatus,
          relationshipOwnerId: person.relationshipOwnerId ?? "",
          headlineOverride: person.headlineOverride ?? "",
          currentOrganizationOverrideId: person.currentOrganizationOverrideId ?? "",
          source: person.source ?? "",
          sourceUrl: person.sourceUrl ?? "",
          summary: person.summary ?? "",
          doNotContact: person.doNotContact,
          doNotContactReason: person.doNotContactReason ?? "",
          // The form's "practiceAreaIds" field actually carries Practice enum
          // keys ("FINANCE" etc, not real PracticeArea row ids) -- see
          // syncPersonPracticeAreas/practiceAreaIdsForPractices in actions.ts,
          // which bridges those keys to the workspace's real PracticeArea
          // rows on save. Passing the real ids here (as the field's name
          // suggests) crashes RolePicker, which expects a Practice key.
          practiceAreaIds: person.practiceAreas.map((pa) => practiceFromAreaName(pa.practiceArea.name)).filter((p): p is NonNullable<typeof p> => Boolean(p)),
          languages: person.languages,
          // Candidate-only -- hydrating these is essential: without them the
          // form would show blank Package/PE fields for an existing
          // candidate, and saving would silently wipe them (the bug this
          // fixes; see the Round 6 commit notes for P9).
          seniority: candidateProfile?.seniorityValues?.[0] ?? "",
          peBackedRolesCount: candidateProfile?.peBackedRolesCount ?? "",
          exitsDelivered: candidateProfile?.exitsDelivered ?? "",
          yearsInRole: candidateProfile?.totalYearsExperience ?? "",
          dealExperience: candidateProfile?.dealExperience ?? [],
          candidateSectorIds: candidateProfile?.sectorExperience.map((s) => s.sectorId) ?? [],
          currentBaseAmount: candidateProfile?.currentBaseAmount?.toString() ?? "",
          currentBaseCurrency: candidateProfile?.currentBaseCurrency ?? "GBP",
          currentBonusPercentage: candidateProfile?.currentBonusPercentage?.toString() ?? "",
          equityType: candidateProfile?.equityType ?? "",
          noticePeriodValue: candidateProfile?.noticePeriodValue ?? "",
          noticePeriodUnit: candidateProfile?.noticePeriodUnit ?? "",
          openTo: candidateProfile?.openTo ?? [],
          lookingStatus: candidateProfile?.lookingStatus ?? "",
          preferredCountries: candidateProfile?.preferredCountries ?? [],
          // Client contact-only
          roleAtFirm: clientContactProfile?.roleAtFirm ?? "",
          coveredPortfolioCompanyIds: clientContactProfile?.coveredPortfolioCompanies.map((c) => c.organizationId) ?? [],
          contactRelationship: clientContactProfile?.relationship ?? "",
          decisionRole: clientContactProfile?.decisionRole ?? "",
        }}
      />
    </div>
  );
}
