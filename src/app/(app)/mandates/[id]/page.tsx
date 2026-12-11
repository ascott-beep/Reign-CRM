import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, canViewMandate } from "@/lib/permissions";
import { PermissionDeniedState } from "@/components/shell/states";
import { RecordViewTracker } from "@/components/shell/record-view-tracker";
import { CreatedToast } from "@/components/shell/created-toast";
import { StageBar } from "@/components/ui/stage-bar";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NextUpCard } from "@/components/ui/next-up-card";
import { OrganizationHoverCard } from "@/components/shell/entity-hover-card";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { getMandateTimeline } from "@/lib/timeline";
import { getMandateEmailThreads } from "@/lib/email-threads";
import { EmailsTab } from "@/components/ui/emails-tab";
import { InterviewsTab } from "../interviews-tab";
import { OfferTab } from "../offer-tab";
import { DocumentsTab } from "../../documents/documents-tab";
import type { CandidateOption } from "../add-candidate-dialog";
import type { CandidateRow } from "../candidates-table";
import type { BoardCandidate } from "../candidate-board";
import { CandidatesTab } from "../candidates-tab";
import { FeesTab } from "../fees-tab";
import { ensureMandateFeeInstalments } from "../fees-actions";
import { MandateHeaderActions } from "../mandate-header-actions";
import { MandateBanner } from "../mandate-banner";
import { RecordTimelineCard } from "@/components/ui/record-timeline-card";
import { MandateTabsRoot } from "../mandate-tabs";
import { MandateOverviewTab } from "../mandate-overview-tab";
import { Card, CardContent } from "@/components/ui/card";
import {
  mandateConsistencyCheck,
  candidateStep,
  candidatePlainStatus,
  fitLabel,
  candidateNextStepFallback,
  isCandidateHidden,
  estimatedMandateFeeAmount,
  MANDATE_STAGE_BAR_STEPS,
  MANDATE_STAGE_BAR_STEP_LABELS,
  mandateStageBarCurrentIndex,
} from "@/lib/rules";
import { isAiConfigured } from "@/lib/ai-config";

function currentTitle(person: { headlineOverride: string | null; employmentHistories: { jobTitle: string }[] }) {
  return person.headlineOverride?.split(",")[0] ?? person.employmentHistories[0]?.jobTitle ?? null;
}

function currentCompany(person: { employmentHistories: { organization: { name: string } | null; employerNameFallback: string | null }[] }) {
  return person.employmentHistories[0]?.organization?.name ?? person.employmentHistories[0]?.employerNameFallback ?? null;
}

export default async function MandateDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; thread?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { tab, thread } = await searchParams;

  if (!(await canViewMandate(user, id))) {
    return <PermissionDeniedState description="This mandate is highly confidential and you are not assigned to it." />;
  }

  const mandate = await prisma.mandate.findFirst({
    where: { id, workspaceId: user.workspaceId },
    include: {
      hiringOrganization: true,
      portfolioCompany: true,
      owner: true,
      hiringManagerPerson: true,
      internalTalentPerson: true,
      sourceOpportunity: { include: { relatedFunds: { include: { organization: true } } } },
      relatedFunds: { include: { organization: true } },
      stakeholders: { include: { person: true } },
      assignedUsers: { include: { user: true } },
      criteria: { orderBy: { position: "asc" } },
      primaryNextTask: { include: { assignedUser: true } },
      candidateProcesses: {
        include: {
          candidatePerson: {
            include: {
              candidateProfile: true,
              employmentHistories: { where: { isCurrent: true }, take: 1, include: { organization: { select: { name: true } } } },
            },
          },
          primaryNextTask: true,
          offers: { orderBy: { createdAt: "desc" } },
          placement: true,
        },
        orderBy: { updatedAt: "desc" },
      },
    },
  });
  if (!mandate) notFound();

  // Round 9 bug 15: seeds the standard instalment rows the first time this
  // mandate's Fees tab is looked at, so the findMany just below always has
  // something to read -- see fees-actions.ts for why this isn't a form.
  await ensureMandateFeeInstalments(mandate.id);

  const [timeline, emailThreads, interviews, documents, allCandidatesRaw, feeInstalments, taskUsers, mailboxConnection] = await Promise.all([
    getMandateTimeline(mandate.id, user.id, user.role),
    getMandateEmailThreads(mandate.id, user.id),
    prisma.interview.findMany({
      where: { candidateProcess: { mandateId: mandate.id } },
      include: {
        candidateProcess: { include: { candidatePerson: true } },
        internalParticipants: { include: { user: true } },
        externalParticipants: { include: { person: true } },
      },
      orderBy: { scheduledStart: "desc" },
    }),
    prisma.documentMandate.findMany({ where: { mandateId: mandate.id }, include: { document: { include: { uploadedBy: true } } } }),
    prisma.person.findMany({
      where: { workspaceId: user.workspaceId, archivedAt: null, personTypes: { has: "CANDIDATE" } },
      select: { id: true, firstName: true, lastName: true, headlineOverride: true, employmentHistories: { where: { isCurrent: true }, take: 1 } },
      orderBy: { lastName: "asc" },
    }),
    prisma.mandateFeeInstalment.findMany({ where: { mandateId: mandate.id }, orderBy: { sortOrder: "asc" } }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    prisma.mailboxConnection.findFirst({ where: { userId: user.id, emailSyncEnabled: true, status: "ACTIVE" }, select: { emailAddress: true } }),
  ]);

  const existingStageByPerson = new Map(mandate.candidateProcesses.map((p) => [p.candidatePersonId, p.stage]));
  const candidateOptions: CandidateOption[] = allCandidatesRaw.map((c) => ({
    id: c.id,
    firstName: c.firstName,
    lastName: c.lastName,
    title: currentTitle(c),
    existingStage: existingStageByPerson.get(c.id) ?? null,
  }));

  const candidateRows: CandidateRow[] = mandate.candidateProcesses.map((p) => {
    const step = candidateStep(p.stage);
    const status = candidatePlainStatus(p.stage);
    const nextStepText = p.primaryNextTask?.title ?? candidateNextStepFallback(p.stage, p.candidatePerson.firstName);
    return {
      id: p.id,
      candidatePersonId: p.candidatePersonId,
      candidateFirstName: p.candidatePerson.firstName,
      candidateName: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}`,
      candidateTitle: currentTitle(p.candidatePerson),
      statusLabel: status.label,
      step: step?.step ?? 1,
      fit: p.candidatePerson.candidateProfile ? fitLabel(p.candidatePerson.candidateProfile.rating) : null,
      nextStepText,
      nextStepDueDate: p.primaryNextTask?.dueDate ?? null,
      hidden: isCandidateHidden(p.stage),
    };
  });
  const visibleCandidateRows = candidateRows.filter((r) => !r.hidden).sort((a, b) => b.step - a.step);
  const hiddenCandidateRows = candidateRows.filter((r) => r.hidden);

  const boardCandidates: BoardCandidate[] = mandate.candidateProcesses.map((p) => ({
    id: p.id,
    candidateFirstName: p.candidatePerson.firstName,
    candidateName: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}`,
    candidateTitle: currentTitle(p.candidatePerson),
    candidateCompany: currentCompany(p.candidatePerson),
    stage: p.stage,
    // R7 03: same expression candidateRows above already uses for its own
    // next-step text, so the board and the List view never disagree.
    nextStepText: p.primaryNextTask?.title ?? candidateNextStepFallback(p.stage, p.candidatePerson.firstName),
  }));

  const banner = mandateConsistencyCheck(
    mandate,
    mandate.candidateProcesses.map((p) => ({ id: p.id, stage: p.stage, candidateFirstName: p.candidatePerson.firstName, candidateLastName: p.candidatePerson.lastName })),
  );

  const interviewsDone = ["OFFER", "FILLED"].includes(mandate.status);
  const offerDone = mandate.status === "FILLED";

  // Round 11 Pack C (C12): header subtitle is just client, fee, employment type,
  // work arrangement, city -- base salary and the fuller "pct%, amount" fee
  // breakdown now live on the Overview tab's Package and fee card instead.
  const feeAmount = mandate.fixedFeeAmount ? Number(mandate.fixedFeeAmount) : estimatedMandateFeeAmount(mandate);
  const feeAmountText = feeAmount ? formatMoney(feeAmount, mandate.fixedFeeCurrency ?? mandate.baseCurrency) : "";
  const feeOverviewText = mandate.feePercentage && feeAmountText ? `${mandate.feePercentage}%, ${feeAmountText}` : mandate.feePercentage ? `${mandate.feePercentage}%` : feeAmountText;
  const metaParts: string[] = [];
  if (feeAmountText) metaParts.push(`${feeAmountText} fee`);
  metaParts.push(label(mandate.employmentType));
  if (mandate.workArrangement) metaParts.push(label(mandate.workArrangement));
  if (mandate.city) metaParts.push(mandate.city);

  // Section 4 composer "With" picker — the record's contacts, and on mandates its candidates.
  const composerPeople = [
    ...mandate.stakeholders.map((s) => ({ id: s.personId, name: `${s.person.firstName} ${s.person.lastName}` })),
    ...mandate.candidateProcesses.map((p) => ({ id: p.candidatePersonId, name: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}` })),
  ];

  // C6: same contacts, with an email address where there is one, for the New email pop-up's To/Cc/Bcc chips -- the hiring manager comes first so they're the default "To" the same way the lead contact is on an opportunity.
  const emailPeople = [
    ...(mandate.hiringManagerPerson
      ? [{ id: mandate.hiringManagerPerson.id, name: `${mandate.hiringManagerPerson.firstName} ${mandate.hiringManagerPerson.lastName}`, email: mandate.hiringManagerPerson.primaryEmail }]
      : []),
    ...mandate.stakeholders
      .filter((s) => s.personId !== mandate.hiringManagerPerson?.id)
      .map((s) => ({ id: s.personId, name: `${s.person.firstName} ${s.person.lastName}`, email: s.person.primaryEmail })),
    ...mandate.candidateProcesses.map((p) => ({ id: p.candidatePersonId, name: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}`, email: p.candidatePerson.primaryEmail })),
  ];

  // Round 8 Part E "Add call notes": pre-filled "With" is the relevant people
  // linked to the mandate (hiring manager + stakeholders, deduped).
  const callNotesWithPeopleDefault = [
    ...(mandate.hiringManagerPerson ? [{ id: mandate.hiringManagerPerson.id, firstName: mandate.hiringManagerPerson.firstName, lastName: mandate.hiringManagerPerson.lastName }] : []),
    ...mandate.stakeholders.map((s) => ({ id: s.personId, firstName: s.person.firstName, lastName: s.person.lastName })),
  ].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);
  const aiConfigured = isAiConfigured();
  const allPeopleOptions = await prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 500 });

  return (
    <div className="flex flex-col gap-6">
      <RecordViewTracker type="mandate" id={mandate.id} label={mandate.title} meta={mandate.hiringOrganization.name} href={`/mandates/${mandate.id}`} />
      <CreatedToast />
      <header className="flex flex-col gap-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[13px] text-[var(--color-muted)]">
              <Link href="/mandates" className="text-[var(--color-muted)] no-underline">
                Mandates
              </Link>
            </div>
            <h1 className="mt-2.5 text-[26px] font-light leading-tight tracking-[-0.01em]">{mandate.title}</h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[14.5px] text-[var(--color-ink2)]">
              <OrganizationHoverCard organizationId={mandate.hiringOrganizationId} name={mandate.hiringOrganization.name} typeLabel={label(mandate.hiringOrganization.type)}>
                <Link href={`/organisations/${mandate.hiringOrganizationId}`} className="text-[var(--color-ink)] no-underline">
                  {mandate.hiringOrganization.name}
                </Link>
              </OrganizationHoverCard>
              {mandate.portfolioCompany ? (
                <span className="flex items-center gap-3.5">
                  <span className="text-[var(--color-muted)]" aria-hidden="true">&middot;</span>
                  <OrganizationHoverCard organizationId={mandate.portfolioCompany.id} name={mandate.portfolioCompany.name} typeLabel={label(mandate.portfolioCompany.type)}>
                    <Link href={`/organisations/${mandate.portfolioCompany.id}`} className="text-[var(--color-ink)] no-underline">
                      {mandate.portfolioCompany.name}
                    </Link>
                  </OrganizationHoverCard>
                </span>
              ) : null}
              {metaParts.map((p) => (
                <span key={p} className="flex items-center gap-3.5">
                  <span className="text-[var(--color-muted)]" aria-hidden="true">&middot;</span>
                  <span>{p}</span>
                </span>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <MandateHeaderActions
              mandateId={mandate.id}
              mandateTitle={mandate.title}
              orgName={mandate.hiringOrganization.name}
              currentStatus={mandate.status}
              candidates={candidateOptions}
              recordName={mandate.title}
              editHref={`/mandates/${mandate.id}/edit`}
              listHref="/mandates"
              isAdmin={user.role === "ADMIN"}
              withPeopleDefault={callNotesWithPeopleDefault}
              allPeople={allPeopleOptions}
              aiConfigured={aiConfigured}
            />
          </div>
        </div>
      </header>

      {banner ? <MandateBanner mandateId={mandate.id} banner={banner} /> : null}

      <div className="mb-4">
        <StageBar steps={MANDATE_STAGE_BAR_STEPS.map((s) => ({ key: s, label: MANDATE_STAGE_BAR_STEP_LABELS[s] }))} currentIndex={mandateStageBarCurrentIndex(mandate.status)} />
      </div>

      <MandateTabsRoot defaultValue={tab ?? "overview"} key={`${tab ?? "overview"}-${thread ?? ""}`}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
          <TabsTrigger value="activity-view">Timeline</TabsTrigger>
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="interviews" className="gap-1.5">
            {interviewsDone ? <DoneTick /> : null} Interviews
          </TabsTrigger>
          <TabsTrigger value="offer" className="gap-1.5">
            {offerDone ? <DoneTick /> : null} Offer
          </TabsTrigger>
          <TabsTrigger value="fees">Fees</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <MandateOverviewTab
            mandateId={mandate.id}
            editHref={`/mandates/${mandate.id}/edit`}
            candidateStages={mandate.candidateProcesses.map((p) => p.stage)}
            roleSummary={mandate.roleSummary}
            businessContext={mandate.businessContext}
            requiredExperience={mandate.requiredExperience}
            preferredExperience={mandate.preferredExperience}
            criteria={mandate.criteria.map((c) => ({ id: c.id, title: c.title, description: c.description, priority: c.priority }))}
            minBaseAmount={mandate.minBaseAmount ? Number(mandate.minBaseAmount) : null}
            maxBaseAmount={mandate.maxBaseAmount ? Number(mandate.maxBaseAmount) : null}
            baseCurrency={mandate.baseCurrency}
            bonusInformation={mandate.bonusInformation}
            equityInformation={mandate.equityInformation}
            feeText={feeOverviewText}
            engagementModel={mandate.engagementModel}
            paymentTermsDays={mandate.paymentTermsDays}
            termsSignedDate={mandate.termsSignedDate}
            targetShortlistDate={mandate.targetShortlistDate}
            targetCompletionDate={mandate.targetCompletionDate}
            hiringManagerName={mandate.hiringManagerPerson ? `${mandate.hiringManagerPerson.firstName} ${mandate.hiringManagerPerson.lastName}` : null}
            hrContactName={mandate.internalTalentPerson ? `${mandate.internalTalentPerson.firstName} ${mandate.internalTalentPerson.lastName}` : null}
            reportsTo={mandate.reportsTo}
            fundNames={mandate.relatedFunds.map((f) => f.organization.name)}
            seniority={mandate.seniority}
            confidentiality={mandate.confidentiality}
            ownerName={`${mandate.owner.firstName} ${mandate.owner.lastName}`}
          />
        </TabsContent>

        <TabsContent value="activity-view">
          <div className="flex flex-col gap-4">
            <NextUpCard
              task={
                mandate.primaryNextTask
                  ? {
                      id: mandate.primaryNextTask.id,
                      title: mandate.primaryNextTask.title,
                      type: mandate.primaryNextTask.type,
                      dueDate: mandate.primaryNextTask.dueDate,
                      status: mandate.primaryNextTask.status,
                      assigneeName: `${mandate.primaryNextTask.assignedUser.firstName} ${mandate.primaryNextTask.assignedUser.lastName}`,
                    }
                  : null
              }
              users={taskUsers}
              currentUserId={user.id}
              linkContext={{ mandateId: mandate.id }}
              linkLabel={`${mandate.reference} · ${mandate.title}`}
              titleContactName={mandate.hiringManagerPerson ? `${mandate.hiringManagerPerson.firstName} ${mandate.hiringManagerPerson.lastName}` : undefined}
              titleOrgName={mandate.hiringOrganization.name}
            />

            <RecordTimelineCard
              linkContext={{ mandateId: mandate.id, organizationId: mandate.hiringOrganizationId }}
              currentUserId={user.id}
              people={composerPeople}
              emailPeople={emailPeople}
              fromEmail={mailboxConnection?.emailAddress ?? null}
              callNotesContext={{ mandateId: mandate.id }}
              callNotesWithPeopleDefault={callNotesWithPeopleDefault}
              callNotesAllPeople={allPeopleOptions}
              callNotesAiConfigured={aiConfigured}
              items={timeline}
              emptyLabel="Nothing logged yet."
            />
          </div>
        </TabsContent>

        <TabsContent value="emails">
          <EmailsTab
            threads={emailThreads}
            linkContext={{ mandateId: mandate.id, organizationId: mandate.hiringOrganizationId }}
            emailPeople={emailPeople}
            fromEmail={mailboxConnection?.emailAddress ?? null}
            mailboxConnected={Boolean(mailboxConnection)}
            defaultOpenThreadKey={thread}
          />
        </TabsContent>

        <TabsContent value="candidates">
          <CandidatesTab
            mandateId={mandate.id}
            mandateTitle={mandate.title}
            organizationName={mandate.hiringOrganization.name}
            boardCandidates={boardCandidates}
            rows={visibleCandidateRows}
            hiddenRows={hiddenCandidateRows}
          />
        </TabsContent>

        <TabsContent value="interviews">
          <InterviewsTab
            interviews={interviews}
            candidates={mandate.candidateProcesses.map((p) => ({ id: p.id, name: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}` }))}
          />
        </TabsContent>

        <TabsContent value="offer">
          <OfferTab candidates={mandate.candidateProcesses.filter((p) => p.offers.length > 0 || p.placement)} />
        </TabsContent>

        <TabsContent value="fees">
          <div className="flex flex-col gap-4">
            {/*
              Round 9 bug 15: the R4 Mandate fees picture's total/invoiced/
              paid/outstanding boxes and instalments table. The terms grid
              below (engagement model, fee type, payment terms, exclusivity,
              guarantee) isn't in that picture, but nothing else on this page
              shows it either, so it stays rather than being dropped outright.
            */}
            <FeesTab
              mandateId={mandate.id}
              instalments={feeInstalments.map((i) => ({
                id: i.id,
                label: i.label,
                trigger: i.trigger,
                amount: i.amount.toString(),
                currency: i.currency,
                invoicedAt: i.invoicedAt,
                dueDate: i.dueDate,
                paidAt: i.paidAt,
              }))}
              totalFee={feeAmount ?? 0}
              currency={mandate.fixedFeeCurrency ?? mandate.baseCurrency ?? "GBP"}
              feePercentage={mandate.feePercentage ? Number(mandate.feePercentage) : null}
              baseAmountLabel={
                mandate.minBaseAmount && mandate.maxBaseAmount
                  ? `${formatMoney((Number(mandate.minBaseAmount) + Number(mandate.maxBaseAmount)) / 2, mandate.baseCurrency)} midpoint`
                  : mandate.maxBaseAmount
                    ? formatMoney(mandate.maxBaseAmount, mandate.baseCurrency)
                    : mandate.minBaseAmount
                      ? formatMoney(mandate.minBaseAmount, mandate.baseCurrency)
                      : null
              }
            />
            <Card>
              <CardContent className="grid grid-cols-2 gap-4 p-5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Engagement model</dt>
                  <dd>{label(mandate.engagementModel)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Fee type</dt>
                  <dd>{label(mandate.feeType)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Fee</dt>
                  <dd>{mandate.feePercentage && feeAmountText ? `${mandate.feePercentage}% · ${feeAmountText}` : mandate.feePercentage ? `${mandate.feePercentage}%` : feeAmountText}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Payment terms</dt>
                  <dd>{mandate.paymentTermsDays ? `${mandate.paymentTermsDays} days` : ""}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Exclusivity</dt>
                  <dd>{mandate.exclusivity ? "Yes" : "No"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[var(--color-muted)]">Guarantee</dt>
                  <dd>{mandate.guaranteeValue ? `${mandate.guaranteeValue} ${mandate.guaranteeUnit}` : ""}</dd>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="documents">
          <DocumentsTab linkField="mandateId" linkId={mandate.id} documents={documents.map((d) => ({ junctionId: d.id, ...d.document }))} />
        </TabsContent>
      </MandateTabsRoot>
    </div>
  );
}

function DoneTick() {
  return (
    <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[var(--color-pos-bg)] text-[var(--color-pos)]">
      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="m5 12 5 5L20 7" />
      </svg>
    </span>
  );
}
