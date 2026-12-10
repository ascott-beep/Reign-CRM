import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser, canViewMandate, canViewAuditLog } from "@/lib/permissions";
import { PermissionDeniedState, EmptyState } from "@/components/shell/states";
import { RecordViewTracker } from "@/components/shell/record-view-tracker";
import { CreatedToast } from "@/components/shell/created-toast";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { NextUpCard } from "@/components/ui/next-up-card";
import { HistoryWithFilters } from "@/components/ui/history-filters";
import { OrganizationHoverCard, UserHoverCard } from "@/components/shell/entity-hover-card";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { getMandateTimeline } from "@/lib/timeline";
import { formatDate, formatAuditWhen } from "@/lib/datetime";
import { describeAuditLog } from "@/lib/audit";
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
import {
  mandateConsistencyCheck,
  candidateStep,
  candidatePlainStatus,
  fitLabel,
  candidateNextStepFallback,
  isCandidateHidden,
  mandateBoardColumn,
  estimatedMandateFeeAmount,
} from "@/lib/rules";
import { nextActionStatus } from "@/lib/next-action-status";
import { isAiConfigured } from "@/lib/ai-config";

function currentTitle(person: { headlineOverride: string | null; employmentHistories: { jobTitle: string }[] }) {
  return person.headlineOverride?.split(",")[0] ?? person.employmentHistories[0]?.jobTitle ?? null;
}

function currentCompany(person: { employmentHistories: { organization: { name: string } | null; employerNameFallback: string | null }[] }) {
  return person.employmentHistories[0]?.organization?.name ?? person.employmentHistories[0]?.employerNameFallback ?? null;
}

export default async function MandateDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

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
      sourceOpportunity: { include: { relatedFunds: { include: { organization: true } } } },
      relatedFunds: { include: { organization: true } },
      stakeholders: { include: { person: true } },
      assignedUsers: { include: { user: true } },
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

  const [timeline, interviews, documents, auditLogs, allCandidatesRaw, openTasks, feeInstalments] = await Promise.all([
    getMandateTimeline(mandate.id, user.id, user.role),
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
    canViewAuditLog(user.role)
      ? prisma.auditLog.findMany({ where: { entityType: "Mandate", entityId: mandate.id }, include: { actor: true }, orderBy: { timestamp: "desc" } })
      : Promise.resolve([]),
    prisma.person.findMany({
      where: { workspaceId: user.workspaceId, archivedAt: null, personTypes: { has: "CANDIDATE" } },
      select: { id: true, firstName: true, lastName: true, headlineOverride: true, employmentHistories: { where: { isCurrent: true }, take: 1 } },
      orderBy: { lastName: "asc" },
    }),
    prisma.task.findMany({
      where: { mandates: { some: { mandateId: mandate.id } }, status: { in: ["TODO", "IN_PROGRESS"] }, archivedAt: null },
      include: { assignedUser: true },
      orderBy: { dueDate: "asc" },
    }),
    prisma.mandateFeeInstalment.findMany({ where: { mandateId: mandate.id }, orderBy: { sortOrder: "asc" } }),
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
    const dotStatus = nextActionStatus(p.primaryNextTask?.dueDate);
    const nextStepText = p.primaryNextTask?.title ?? candidateNextStepFallback(p.stage, p.candidatePerson.firstName);
    return {
      id: p.id,
      candidatePersonId: p.candidatePersonId,
      candidateFirstName: p.candidatePerson.firstName,
      candidateName: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}`,
      candidateTitle: currentTitle(p.candidatePerson),
      statusLabel: status.label,
      statusTone: status.tone,
      step: step?.step ?? 1,
      fit: p.candidatePerson.candidateProfile ? fitLabel(p.candidatePerson.candidateProfile.rating) : null,
      nextStepText,
      nextStepDueDate: p.primaryNextTask?.dueDate ?? null,
      // Round 3 item 10: only an actual overdue date turns red now, not the stage-based fallback heuristic.
      nextStepUrgent: dotStatus === "overdue",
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
    // R7 03: same two expressions candidateRows above already uses for its
    // dot/next-step text, so the board and the List view never disagree.
    nextStepText: p.primaryNextTask?.title ?? candidateNextStepFallback(p.stage, p.candidatePerson.firstName),
    nextActionStatus: nextActionStatus(p.primaryNextTask?.dueDate),
  }));

  const banner = mandateConsistencyCheck(
    mandate,
    mandate.candidateProcesses.map((p) => ({ id: p.id, stage: p.stage, candidateFirstName: p.candidatePerson.firstName, candidateLastName: p.candidatePerson.lastName })),
  );

  // Round 5 screen 09/13: the Candidates board is now the main view a mandate opens on.
  const flowTab = "candidates";
  const interviewsDone = ["OFFER", "FILLED"].includes(mandate.status);
  const offerDone = mandate.status === "FILLED";

  const metaParts: string[] = [];
  if (mandate.minBaseAmount || mandate.maxBaseAmount) {
    metaParts.push(`${formatMoney(mandate.minBaseAmount, mandate.baseCurrency)} to ${formatMoney(mandate.maxBaseAmount, mandate.baseCurrency)} base`);
  }
  // Round 9 bug 11 / R9MandateTimeline: the agreed fee goes in the header,
  // shown as both the percentage and the amount when the mandate carries
  // both (e.g. "Fee 25% · £35,000"), not just whichever field happens to be
  // set -- it used to only ever show in the Key facts card below, which
  // "Convert to mandate" doesn't take the user to by default.
  const feeAmount = mandate.fixedFeeAmount ? Number(mandate.fixedFeeAmount) : estimatedMandateFeeAmount(mandate);
  const feeAmountText = feeAmount ? formatMoney(feeAmount, mandate.fixedFeeCurrency ?? mandate.baseCurrency) : "";
  if (mandate.feePercentage && feeAmountText) {
    metaParts.push(`Fee ${mandate.feePercentage}% · ${feeAmountText}`);
  } else if (mandate.feePercentage) {
    metaParts.push(`Fee ${mandate.feePercentage}%`);
  } else if (feeAmountText) {
    metaParts.push(`Fee ${feeAmountText}`);
  }
  const employmentParts = [label(mandate.employmentType), mandate.workArrangement ? label(mandate.workArrangement) : null, mandate.city].filter(Boolean);
  if (employmentParts.length) metaParts.push(employmentParts.join(" · "));

  const wonFromFund = mandate.sourceOpportunity?.relatedFunds[0]?.organization.name;
  const isLiveMandate = !["FILLED", "CANCELLED", "ON_HOLD"].includes(mandate.status);
  const boardColumn = mandateBoardColumn(mandate.candidateProcesses.map((p) => p.stage));

  // Section 4 composer "With" picker — the record's contacts, and on mandates its candidates.
  const composerPeople = [
    ...mandate.stakeholders.map((s) => ({ id: s.personId, name: `${s.person.firstName} ${s.person.lastName}` })),
    ...mandate.candidateProcesses.map((p) => ({ id: p.candidatePersonId, name: `${p.candidatePerson.firstName} ${p.candidatePerson.lastName}` })),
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
              </Link>{" "}
              / {mandate.reference}
            </div>
            <h1 className="mt-2.5 flex flex-wrap items-center gap-2.5 text-[28px] font-light leading-tight tracking-[-0.01em]">
              {mandate.title}
              <Badge tone="neutral">{isLiveMandate ? boardColumn : label(mandate.status)}</Badge>
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[14.5px] text-[var(--color-ink2)]">
              <OrganizationHoverCard organizationId={mandate.hiringOrganizationId} name={mandate.hiringOrganization.name} typeLabel={label(mandate.hiringOrganization.type)}>
                <Link href={`/organisations/${mandate.hiringOrganizationId}`} className="text-[var(--color-ink)] no-underline">
                  {mandate.hiringOrganization.name}
                </Link>
              </OrganizationHoverCard>
              {mandate.portfolioCompany ? (
                <span className="flex items-center gap-3.5">
                  <span className="h-3.5 w-px bg-[var(--color-line)]" />
                  <OrganizationHoverCard organizationId={mandate.portfolioCompany.id} name={mandate.portfolioCompany.name} typeLabel={label(mandate.portfolioCompany.type)}>
                    <Link href={`/organisations/${mandate.portfolioCompany.id}`} className="text-[var(--color-ink)] no-underline">
                      {mandate.portfolioCompany.name}
                    </Link>
                  </OrganizationHoverCard>
                </span>
              ) : null}
              {metaParts.map((p) => (
                <span key={p} className="flex items-center gap-3.5">
                  <span className="h-3.5 w-px bg-[var(--color-line)]" />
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

      <Tabs defaultValue={flowTab}>
        <TabsList>
          {/* R8 Part A: Candidates now leads the tab bar (it's already the default tab, flowTab above). */}
          <TabsTrigger value="candidates">Candidates</TabsTrigger>
          <TabsTrigger value="activity-view">Timeline</TabsTrigger>
          <TabsTrigger value="brief">Brief</TabsTrigger>
          <TabsTrigger value="interviews" className="gap-1.5">
            {interviewsDone ? <DoneTick /> : null} Interviews
          </TabsTrigger>
          <TabsTrigger value="offer" className="gap-1.5">
            {offerDone ? <DoneTick /> : null} Offer
          </TabsTrigger>
          <TabsTrigger value="fees">Fees</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
          {canViewAuditLog(user.role) ? <TabsTrigger value="audit">Audit</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="activity-view">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            {/* Round 9 R9MandateTimeline: one Timeline card (log buttons, filter
                chips, history) in the main column, Next up above it. Key facts
                and Reign team move to the right-hand column below. */}
            <div className="flex flex-col gap-4 lg:order-1">
              <NextUpCard
                tasks={openTasks.map((t) => ({
                  id: t.id,
                  title: t.title,
                  dueDate: t.dueDate,
                  status: t.status,
                  assigneeName: `${t.assignedUser.firstName} ${t.assignedUser.lastName}`,
                }))}
                newTaskHref={`/tasks/new?mandateId=${mandate.id}`}
              />

              <RecordTimelineCard
                linkContext={{ mandateId: mandate.id, organizationId: mandate.hiringOrganizationId }}
                currentUserId={user.id}
                people={composerPeople}
                callNotesContext={{ mandateId: mandate.id }}
                callNotesWithPeopleDefault={callNotesWithPeopleDefault}
                callNotesAllPeople={allPeopleOptions}
                callNotesAiConfigured={aiConfigured}
                items={timeline}
                emptyLabel="Nothing logged yet."
              />
            </div>

            <div className="flex flex-col gap-4 lg:order-2">
        <Card>
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Key facts</h3>
              <Link href={`/mandates/${mandate.id}/edit`} className="text-[13px] text-[var(--color-accent)]">
                Edit
              </Link>
            </div>
            <dl className="grid grid-cols-1 gap-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Client</dt>
                <dd className="truncate text-right">
                  <OrganizationHoverCard organizationId={mandate.hiringOrganizationId} name={mandate.hiringOrganization.name} typeLabel={label(mandate.hiringOrganization.type)}>
                    <Link href={`/organisations/${mandate.hiringOrganizationId}`} className="text-[var(--color-accent)]">
                      {mandate.hiringOrganization.name}
                    </Link>
                  </OrganizationHoverCard>
                </dd>
              </div>
              {mandate.portfolioCompany ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--color-ink-subtle)]">Portfolio company</dt>
                  <dd className="truncate text-right">
                    <OrganizationHoverCard organizationId={mandate.portfolioCompany.id} name={mandate.portfolioCompany.name} typeLabel={label(mandate.portfolioCompany.type)}>
                      <Link href={`/organisations/${mandate.portfolioCompany.id}`} className="text-[var(--color-accent)]">
                        {mandate.portfolioCompany.name}
                      </Link>
                    </OrganizationHoverCard>
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Fee</dt>
                <dd>
                  {mandate.feePercentage && feeAmountText
                    ? `${mandate.feePercentage}% · ${feeAmountText}`
                    : mandate.feePercentage
                      ? `${mandate.feePercentage}%`
                      : feeAmountText}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Lead consultant</dt>
                <dd className="truncate text-right">
                  <UserHoverCard firstName={mandate.owner.firstName} lastName={mandate.owner.lastName}>
                    <span>{mandate.owner.firstName} {mandate.owner.lastName}</span>
                  </UserHoverCard>
                </dd>
              </div>
              {mandate.hiringManagerPerson ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--color-ink-subtle)]">Hiring manager</dt>
                  <dd className="truncate text-right">{mandate.hiringManagerPerson.firstName} {mandate.hiringManagerPerson.lastName}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Start date</dt>
                <dd>{mandate.startDate ? formatDate(mandate.startDate) : ""}</dd>
              </div>
              {mandate.sourceOpportunity ? (
                <div className="flex flex-col gap-1">
                  <dt className="text-[var(--color-ink-subtle)]">Won from</dt>
                  <dd>
                    <Link href={`/opportunities/${mandate.sourceOpportunity.id}`} className="block w-full truncate text-[var(--color-accent)]">
                      {mandate.sourceOpportunity.name}
                    </Link>
                  </dd>
                </div>
              ) : null}
            </dl>
            {mandate.sourceOpportunity ? (
              <p className="text-xs text-[var(--color-muted)]">
                {mandate.sourceOpportunity.closedAt ? `Won ${formatDate(mandate.sourceOpportunity.closedAt)}` : "Won"}
                {mandate.fixedFeeAmount
                  ? ` · ${formatMoney(mandate.fixedFeeAmount, mandate.fixedFeeCurrency)} fee`
                  : mandate.sourceOpportunity.estimatedFeeAmount
                    ? ` · ${formatMoney(mandate.sourceOpportunity.estimatedFeeAmount, mandate.sourceOpportunity.estimatedFeeCurrency)} estimated fee`
                    : ""}
                {wonFromFund ? ` · introduced by ${wonFromFund}` : ""}
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Reign team on this search (Round 9 R9MandateTimeline). */}
        <Card>
          <CardContent className="flex flex-col gap-3 pt-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Reign team</h3>
              <Link href={`/mandates/${mandate.id}/edit`} className="text-[13px] text-[var(--color-accent)]">
                Edit
              </Link>
            </div>
            <dl className="grid grid-cols-1 gap-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Lead</dt>
                <dd className="truncate text-right">
                  <UserHoverCard firstName={mandate.owner.firstName} lastName={mandate.owner.lastName}>
                    <span>{mandate.owner.firstName} {mandate.owner.lastName}</span>
                  </UserHoverCard>
                </dd>
              </div>
              {mandate.assignedUsers.length > 0 ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--color-ink-subtle)]">Support</dt>
                  <dd className="truncate text-right">{mandate.assignedUsers.map((a) => `${a.user.firstName} ${a.user.lastName}`).join(", ")}</dd>
                </div>
              ) : null}
            </dl>
          </CardContent>
        </Card>
            </div>
          </div>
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

        <TabsContent value="brief">
          <div className="flex flex-wrap items-start gap-4">
            <Card className="min-w-0 flex-[2_1_480px]">
              <CardContent className="flex flex-col gap-4 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">The role</h3>
                  <Link href={`/mandates/${mandate.id}/edit`} className="text-[13px] font-medium text-[var(--color-accent)] hover:underline">
                    Edit
                  </Link>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-medium">Role summary</h3>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-ink2)]">{mandate.roleSummary || ""}</p>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-medium">Business context</h3>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-ink2)]">{mandate.businessContext || ""}</p>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-medium">Must-haves</h3>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-ink2)]">{mandate.requiredExperience || ""}</p>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-medium">Nice to have</h3>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-ink2)]">{mandate.preferredExperience || ""}</p>
                </div>
                <div>
                  <h3 className="mb-1.5 text-sm font-medium">How we will assess</h3>
                  <p className="whitespace-pre-wrap text-sm text-[var(--color-ink2)]">{mandate.assessmentCriteria || ""}</p>
                </div>
              </CardContent>
            </Card>
            <div className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
              <Card>
                <CardContent className="flex flex-col gap-2 p-4 text-sm">
                  <div className="mb-1 flex items-center justify-between">
                    <h3 className="text-[15px] font-medium">Terms</h3>
                    <Link href={`/mandates/${mandate.id}/edit`} className="text-[13px] font-medium text-[var(--color-accent)] hover:underline">
                      Edit
                    </Link>
                  </div>
                  <div className="flex items-center gap-2 border-t border-[var(--color-line)] py-2">
                    {mandate.signedTerms ? <DoneTick /> : null}
                    <span>{mandate.signedTerms && mandate.termsSignedDate ? `Terms signed · ${formatDate(mandate.termsSignedDate)}` : "Terms not yet signed"}</span>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Engagement model</dt>
                    <dd>{label(mandate.engagementModel)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Fee basis</dt>
                    <dd>
                      {mandate.feePercentage
                        ? `${label(mandate.feeType)} · ${mandate.feePercentage}%`
                        : mandate.fixedFeeAmount
                          ? formatMoney(mandate.fixedFeeAmount, mandate.baseCurrency)
                          : ""}
                    </dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Payment terms</dt>
                    <dd>{mandate.paymentTermsDays ? `${mandate.paymentTermsDays} days` : ""}</dd>
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="flex flex-col gap-2 p-4 text-sm">
                  <h3 className="mb-1 text-[15px] font-medium">Details</h3>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Seniority</dt>
                    <dd>{mandate.seniority ? label(mandate.seniority) : ""}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Number of hires</dt>
                    <dd>{mandate.numberOfHires}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Target completion</dt>
                    <dd>{mandate.targetCompletionDate ? formatDate(mandate.targetCompletionDate) : ""}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Related funds</dt>
                    <dd className="text-right">{mandate.relatedFunds.map((f) => f.organization.name).join(", ") || ""}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--color-line)] py-2">
                    <dt className="text-[var(--color-muted)]">Confidential</dt>
                    <dd>{mandate.confidentiality === "OPEN" ? "No" : label(mandate.confidentiality)}</dd>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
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

        {canViewAuditLog(user.role) ? (
          <TabsContent value="audit">
            <Card>
              <CardContent className="pt-4">
                <h3 className="mb-3.5 text-base font-semibold">Changes to this mandate</h3>
                {auditLogs.length === 0 ? (
                  <EmptyState title="No audit history" />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>When</TableHead>
                        <TableHead>Who</TableHead>
                        <TableHead>What changed</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell className="whitespace-nowrap text-[var(--color-ink-subtle)]">{formatAuditWhen(a.timestamp)}</TableCell>
                          <TableCell className="whitespace-nowrap">{a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : "System"}</TableCell>
                          <TableCell>{describeAuditLog(a)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
        </Tabs>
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
