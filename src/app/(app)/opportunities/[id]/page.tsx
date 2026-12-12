import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveRestore, ArrowRight } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { PageHeader } from "@/components/shell/page-header";
import { EmptyState } from "@/components/shell/states";
import { RecordViewTracker } from "@/components/shell/record-view-tracker";
import { CreatedToast } from "@/components/shell/created-toast";
import { Button } from "@/components/ui/button";
import { restoreRecordAction } from "@/lib/delete-actions";
import { StatusBadge } from "@/components/ui/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { StageBar } from "@/components/ui/stage-bar";
import { PersonHoverCard, OrganizationHoverCard, UserHoverCard } from "@/components/shell/entity-hover-card";
import { NextUpCard } from "@/components/ui/next-up-card";
import { HistoryWithFilters } from "@/components/ui/history-filters";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { getOpportunityTimeline } from "@/lib/timeline";
import { getOpportunityEmailThreads } from "@/lib/email-threads";
import { EmailsTab } from "@/components/ui/emails-tab";
import {
  OPPORTUNITY_STAGE_BAR_STEPS,
  OPPORTUNITY_STAGE_BAR_LABELS,
  OPEN_OPPORTUNITY_STAGES,
  opportunityStageBarStep,
  opportunityProbability,
  chanceOfWinningLabel,
  mandateStatusLabel,
} from "@/lib/rules";
import { formatDate } from "@/lib/datetime";
import { UploadDocumentDialog } from "../../documents/upload-document-dialog";
import { RecordTimelineCard } from "@/components/ui/record-timeline-card";
import { OpportunityHeaderActions } from "../opportunity-header-actions";
import { OpportunityStageBar } from "../opportunity-stage-bar";
import { isAiConfigured } from "@/lib/ai-config";
import { opportunityDisplayTitle } from "@/lib/opportunity-title";

export default async function OpportunityDetailPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; thread?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { tab, thread } = await searchParams;

  const opportunity = await prisma.opportunity.findFirst({
    where: { id, workspaceId: user.workspaceId },
    include: {
      hiringOrganization: true,
      portfolioCompany: true,
      owner: true,
      createdBy: true,
      leadContactPerson: { include: { clientContactProfile: true } },
      sourcePerson: true,
      relatedFunds: { include: { organization: true } },
      stakeholders: { include: { person: true } },
      mandates: { orderBy: { createdAt: "asc" } },
      roles: { orderBy: { position: "asc" } },
      practices: { include: { practiceArea: true } },
    },
  });
  if (!opportunity) notFound();

  // Round 11 Pack C review (item 8): computed at read time, not trusted from
  // the stored `name` column -- a role opportunity reads "Role at Company"
  // regardless of how (or when) the record was created.
  const displayTitle = opportunityDisplayTitle(opportunity);

  const wonMandate = opportunity.mandates[0] ?? null;

  const [timeline, emailThreads, documents, stageHistory, taskUsers, mailboxConnection] = await Promise.all([
    getOpportunityTimeline(opportunity.id, user.id, user.role),
    getOpportunityEmailThreads(opportunity.id, user.id),
    prisma.documentOpportunity.findMany({ where: { opportunityId: opportunity.id }, include: { document: true } }),
    prisma.opportunityStageHistory.findMany({ where: { opportunityId: opportunity.id }, orderBy: { changedAt: "asc" } }),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    prisma.mailboxConnection.findFirst({ where: { userId: user.id, emailSyncEnabled: true, status: "ACTIVE" }, select: { emailAddress: true } }),
  ]);

  const primaryNextTask = opportunity.primaryNextTaskId
    ? await prisma.task.findUnique({ where: { id: opportunity.primaryNextTaskId }, include: { assignedUser: true } })
    : null;

  const barStep = opportunityStageBarStep(opportunity.stage, stageHistory);
  // Round 6 Q5 (R6 screen 04): the design's header/Key facts layout (Client,
  // Contact in the header, Chance, etc) is for an open, unconverted
  // opportunity; Lost/On hold/already-converted keep their own existing
  // layout below, since no R6 screen covers those states.
  const isOpenUnconverted = !wonMandate && (OPEN_OPPORTUNITY_STAGES as string[]).includes(opportunity.stage);
  const practiceNames = opportunity.practices.map((p) => p.practiceArea.name);

  // Section 4 composer "With" picker — the record's contacts.
  const composerPeople = [
    ...(opportunity.leadContactPerson ? [{ id: opportunity.leadContactPerson.id, name: `${opportunity.leadContactPerson.firstName} ${opportunity.leadContactPerson.lastName}` }] : []),
    ...opportunity.stakeholders
      .filter((s) => s.personId !== opportunity.leadContactPerson?.id)
      .map((s) => ({ id: s.personId, name: `${s.person.firstName} ${s.person.lastName}` })),
  ];

  // C6: same contacts, with an email address where there is one, for the New email pop-up's To/Cc/Bcc chips.
  const emailPeople = [
    ...(opportunity.leadContactPerson
      ? [{ id: opportunity.leadContactPerson.id, name: `${opportunity.leadContactPerson.firstName} ${opportunity.leadContactPerson.lastName}`, email: opportunity.leadContactPerson.primaryEmail }]
      : []),
    ...opportunity.stakeholders
      .filter((s) => s.personId !== opportunity.leadContactPerson?.id)
      .map((s) => ({ id: s.personId, name: `${s.person.firstName} ${s.person.lastName}`, email: s.person.primaryEmail })),
  ];

  // Round 8 Part E "Add call notes": pre-filled "With" is the relevant people linked to the opportunity (lead contact + stakeholders, deduped).
  const callNotesWithPeopleDefault = [
    ...(opportunity.leadContactPerson ? [{ id: opportunity.leadContactPerson.id, firstName: opportunity.leadContactPerson.firstName, lastName: opportunity.leadContactPerson.lastName }] : []),
    ...opportunity.stakeholders.map((s) => ({ id: s.personId, firstName: s.person.firstName, lastName: s.person.lastName })),
  ].filter((p, i, arr) => arr.findIndex((x) => x.id === p.id) === i);
  const aiConfigured = isAiConfigured();
  const allPeopleOptions = await prisma.person.findMany({ where: { workspaceId: user.workspaceId, archivedAt: null }, select: { id: true, firstName: true, lastName: true }, orderBy: [{ firstName: "asc" }, { lastName: "asc" }], take: 500 });

  const rightColumn = (
    <>
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Key facts</h3>
                <Link href={`/opportunities/${opportunity.id}/edit`} className="text-[13px] text-[var(--color-accent)]">
                  Edit
                </Link>
              </div>
              <dl className="grid grid-cols-1 gap-2 text-sm">
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--color-ink-subtle)]">Client</dt>
                  <dd className="truncate text-right">
                    <OrganizationHoverCard organizationId={opportunity.hiringOrganizationId} name={opportunity.hiringOrganization.name} typeLabel={label(opportunity.hiringOrganization.type)}>
                      <Link href={`/organisations/${opportunity.hiringOrganizationId}`} className="text-[var(--color-accent)]">
                        {opportunity.hiringOrganization.name}
                      </Link>
                    </OrganizationHoverCard>
                  </dd>
                </div>
                {opportunity.portfolioCompany ? (
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--color-ink-subtle)]">Portfolio Company</dt>
                    <dd className="truncate text-right">
                      <OrganizationHoverCard organizationId={opportunity.portfolioCompany.id} name={opportunity.portfolioCompany.name} typeLabel={label(opportunity.portfolioCompany.type)}>
                        <Link href={`/organisations/${opportunity.portfolioCompany.id}`} className="text-[var(--color-accent)]">
                          {opportunity.portfolioCompany.name}
                        </Link>
                      </OrganizationHoverCard>
                    </dd>
                  </div>
                ) : null}

                {wonMandate ? (
                  <>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Agreed fee</dt>
                      <dd>{formatMoney(wonMandate.fixedFeeAmount ?? opportunity.estimatedFeeAmount, wonMandate.fixedFeeCurrency ?? opportunity.estimatedFeeCurrency)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Owner</dt>
                      <dd className="truncate text-right">
                        <UserHoverCard firstName={opportunity.owner.firstName} lastName={opportunity.owner.lastName}>
                          <span>{opportunity.owner.firstName} {opportunity.owner.lastName}</span>
                        </UserHoverCard>
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Live search</dt>
                      <dd className="truncate text-right">
                        <Link href={`/mandates/${wonMandate.id}`} className="text-[var(--color-accent)]">
                          {wonMandate.reference} · {mandateStatusLabel(wonMandate.status)}
                        </Link>
                      </dd>
                    </div>
                  </>
                ) : (
                  <>
                    {practiceNames.length > 0 ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Practice</dt>
                        <dd className="truncate text-right">{practiceNames.join(", ")}</dd>
                      </div>
                    ) : null}
                    {opportunity.estimatedFeeAmount ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Estimated fee</dt>
                        <dd>{formatMoney(opportunity.estimatedFeeAmount, opportunity.estimatedFeeCurrency)}</dd>
                      </div>
                    ) : null}
                    {opportunity.stage !== "LOST" ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Chance</dt>
                        <dd>{chanceOfWinningLabel(opportunityProbability(opportunity))}</dd>
                      </div>
                    ) : null}
                    {opportunity.expectedDecisionDate ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Expected close</dt>
                        <dd>{formatDate(opportunity.expectedDecisionDate)}</dd>
                      </div>
                    ) : null}
                    {opportunity.type !== "UNKNOWN" ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Type</dt>
                        <dd>{label(opportunity.type)}</dd>
                      </div>
                    ) : null}
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Source</dt>
                      <dd>{label(opportunity.source)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Owner</dt>
                      <dd className="truncate text-right">
                        <UserHoverCard firstName={opportunity.owner.firstName} lastName={opportunity.owner.lastName}>
                          <span>{opportunity.owner.firstName} {opportunity.owner.lastName}</span>
                        </UserHoverCard>
                      </dd>
                    </div>
                    {opportunity.stage === "LOST" ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Loss reason</dt>
                        <dd className="truncate text-right">
                          {label(opportunity.lossReason)} {opportunity.lossExplanation ? `· ${opportunity.lossExplanation}` : ""}
                        </dd>
                      </div>
                    ) : null}
                    {opportunity.stage === "ON_HOLD" && opportunity.onHoldReason ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">On hold</dt>
                        <dd className="truncate text-right">{opportunity.onHoldReason}</dd>
                      </div>
                    ) : null}
                    {opportunity.stage === "ON_HOLD" && opportunity.holdReviewDate ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[var(--color-ink-subtle)]">Review on</dt>
                        <dd>{formatDate(opportunity.holdReviewDate)}</dd>
                      </div>
                    ) : null}
                  </>
                )}
              </dl>
            </CardContent>
          </Card>

          {opportunity.leadContactPerson ? (
            <Card>
              <CardContent className="flex flex-col gap-3 pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Client side</h3>
                  <Link href={`/opportunities/${opportunity.id}/edit`} className="text-[13px] text-[var(--color-accent)]">
                    Edit
                  </Link>
                </div>
                <dl className="grid grid-cols-1 gap-2 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-[var(--color-ink-subtle)]">Contact</dt>
                    <dd className="truncate text-right">
                      <PersonHoverCard personId={opportunity.leadContactPerson.id} firstName={opportunity.leadContactPerson.firstName} lastName={opportunity.leadContactPerson.lastName}>
                        <Link href={`/people/${opportunity.leadContactPerson.id}`} className="text-[var(--color-accent)]">
                          {opportunity.leadContactPerson.firstName} {opportunity.leadContactPerson.lastName}
                        </Link>
                      </PersonHoverCard>
                    </dd>
                  </div>
                  {opportunity.leadContactPerson.clientContactProfile?.roleAtFirm ? (
                    <div className="flex justify-between gap-2">
                      <dt className="text-[var(--color-ink-subtle)]">Role</dt>
                      <dd>{label(opportunity.leadContactPerson.clientContactProfile.roleAtFirm)}</dd>
                    </div>
                  ) : null}
                </dl>
              </CardContent>
            </Card>
          ) : null}
    </>
  );

  return (
    <div>
      <RecordViewTracker type="opportunity" id={opportunity.id} label={displayTitle} meta={opportunity.hiringOrganization.name} href={`/opportunities/${opportunity.id}`} />
      <CreatedToast />
      <PageHeader
        title={
          <div className="flex items-center gap-2">
            {displayTitle}
            {/* Round 6 Q5: the stage bar (or, for Lost, the absence of one) already
                says where an open opportunity stands — this badge is kept only for
                Lost and On hold, which have no other visible status marker on this
                page, matching the R6 04 screenshot's plain title for every other case. */}
            {["LOST", "ON_HOLD"].includes(opportunity.stage) ? <StatusBadge value={opportunity.stage} /> : null}
          </div>
        }
        description={
          isOpenUnconverted ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {opportunity.leadContactPerson ? (
                <PersonHoverCard personId={opportunity.leadContactPerson.id} firstName={opportunity.leadContactPerson.firstName} lastName={opportunity.leadContactPerson.lastName}>
                  <Link href={`/people/${opportunity.leadContactPerson.id}`} className="text-[var(--color-accent)]">
                    {opportunity.leadContactPerson.firstName} {opportunity.leadContactPerson.lastName}
                  </Link>
                </PersonHoverCard>
              ) : null}
              {opportunity.estimatedFeeAmount ? (
                <span>
                  {opportunity.leadContactPerson ? "· " : ""}
                  {formatMoney(opportunity.estimatedFeeAmount, opportunity.estimatedFeeCurrency)} · {chanceOfWinningLabel(opportunityProbability(opportunity))}
                </span>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <OrganizationHoverCard organizationId={opportunity.hiringOrganizationId} name={opportunity.hiringOrganization.name} typeLabel={label(opportunity.hiringOrganization.type)}>
                <Link href={`/organisations/${opportunity.hiringOrganizationId}`} className="text-[var(--color-accent)]">
                  {opportunity.hiringOrganization.name}
                </Link>
              </OrganizationHoverCard>
              {opportunity.portfolioCompany ? (
                <>
                  <span className="text-[var(--color-ink-subtle)]">·</span>
                  <OrganizationHoverCard
                    organizationId={opportunity.portfolioCompany.id}
                    name={opportunity.portfolioCompany.name}
                    typeLabel={label(opportunity.portfolioCompany.type)}
                  >
                    <Link href={`/organisations/${opportunity.portfolioCompany.id}`} className="text-[var(--color-accent)]">
                      {opportunity.portfolioCompany.name}
                    </Link>
                  </OrganizationHoverCard>
                </>
              ) : null}
              <span>
                {wonMandate
                  ? formatMoney(wonMandate.fixedFeeAmount ?? opportunity.estimatedFeeAmount, wonMandate.fixedFeeCurrency ?? opportunity.estimatedFeeCurrency)
                  : formatMoney(opportunity.estimatedFeeAmount, opportunity.estimatedFeeCurrency)}{" "}
                {wonMandate ? "agreed fee" : "estimated fee"}
              </span>
              <UserHoverCard firstName={opportunity.owner.firstName} lastName={opportunity.owner.lastName}>
                <span>Owner {opportunity.owner.firstName} {opportunity.owner.lastName}</span>
              </UserHoverCard>
            </div>
          )
        }
        actions={
          <>
            <OpportunityHeaderActions
              opportunityId={opportunity.id}
              currentStage={opportunity.stage}
              context={`${displayTitle}${opportunity.estimatedFeeAmount ? ` · ${formatMoney(opportunity.estimatedFeeAmount, opportunity.estimatedFeeCurrency)}` : ""}`}
              recordName={displayTitle}
              editHref={`/opportunities/${opportunity.id}/edit`}
              listHref="/opportunities"
              isAdmin={user.role === "ADMIN"}
              locked={Boolean(wonMandate)}
              withPeopleDefault={callNotesWithPeopleDefault}
              allPeople={allPeopleOptions}
              aiConfigured={aiConfigured}
            />
            {user.role === "ADMIN" && opportunity.archivedAt ? (
              <form action={() => restoreRecordAction("OPPORTUNITY", opportunity.id)}>
                <Button type="submit" variant="secondary">
                  <ArchiveRestore className="h-4 w-4" /> Restore
                </Button>
              </form>
            ) : null}
          </>
        }
      />

      {wonMandate ? (
        <div className="mb-4 flex items-center justify-between gap-4 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-chip)] px-5 py-3.5">
          <div>
            <p className="text-sm font-medium text-[var(--color-ink)]">
              Won on {opportunity.closedAt ? formatDate(opportunity.closedAt) : formatDate(wonMandate.createdAt)} · now a live search
            </p>
            <p className="text-xs text-[var(--color-ink-subtle)]">Contacts, notes, files and activity history moved to the mandate. Stage changes are locked.</p>
          </div>
          <Button asChild>
            <Link href={`/mandates/${wonMandate.id}`}>
              View live search <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      ) : null}

      {!["LOST"].includes(opportunity.stage) ? (
        <div className="mb-4">
          {wonMandate ? (
            <StageBar steps={OPPORTUNITY_STAGE_BAR_STEPS.map((s) => ({ key: s, label: OPPORTUNITY_STAGE_BAR_LABELS[s] }))} currentIndex={barStep - 1} />
          ) : (
            <OpportunityStageBar
              opportunityId={opportunity.id}
              currentStage={opportunity.stage}
              steps={OPPORTUNITY_STAGE_BAR_STEPS.map((s) => ({ key: s, label: OPPORTUNITY_STAGE_BAR_LABELS[s] }))}
              currentIndex={barStep - 1}
              recordName={displayTitle}
              context={displayTitle}
              kind={opportunity.kind}
              roles={opportunity.roles.map((r) => ({ id: r.id, title: r.title, employmentType: r.employmentType }))}
            />
          )}
        </div>
      ) : null}

      <Tabs defaultValue={tab ?? "activity"} key={`${tab ?? "activity"}-${thread ?? ""}`}>
        <TabsList>
          <TabsTrigger value="activity">Timeline</TabsTrigger>
          <TabsTrigger value="emails">Emails</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>

        <TabsContent value="activity">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            {/* Round 9 R9OppRecord: one Timeline card (log buttons, filter chips,
                history) in the main column; Next up sits above it. Key facts and
                Client side move to the right-hand column below. */}
            <div className="flex flex-col gap-4 lg:order-1">
              {!wonMandate ? (
                <NextUpCard
                  task={
                    primaryNextTask
                      ? {
                          id: primaryNextTask.id,
                          title: primaryNextTask.title,
                          type: primaryNextTask.type,
                          dueDate: primaryNextTask.dueDate,
                          status: primaryNextTask.status,
                          assigneeName: `${primaryNextTask.assignedUser.firstName} ${primaryNextTask.assignedUser.lastName}`,
                        }
                      : null
                  }
                  users={taskUsers}
                  currentUserId={user.id}
                  linkContext={{ opportunityId: opportunity.id }}
                  linkLabel={displayTitle}
                  titleContactName={opportunity.leadContactPerson ? `${opportunity.leadContactPerson.firstName} ${opportunity.leadContactPerson.lastName}` : undefined}
                  titleOrgName={opportunity.hiringOrganization.name}
                />
              ) : null}

              {!wonMandate ? (
                <RecordTimelineCard
                  linkContext={{ opportunityId: opportunity.id, organizationId: opportunity.hiringOrganizationId }}
                  currentUserId={user.id}
                  people={composerPeople}
                  emailPeople={emailPeople}
                  fromEmail={mailboxConnection?.emailAddress ?? null}
                  callNotesContext={{ opportunityId: opportunity.id }}
                  callNotesWithPeopleDefault={callNotesWithPeopleDefault}
                  callNotesAllPeople={allPeopleOptions}
                  callNotesAiConfigured={aiConfigured}
                  items={timeline}
                  emptyLabel="Nothing logged yet."
                />
              ) : (
                <Card>
                  <CardContent className="pt-4">
                    <h3 className="mb-3.5 text-sm font-semibold">History</h3>
                    <HistoryWithFilters items={timeline} emptyLabel="Nothing logged yet." />
                  </CardContent>
                </Card>
              )}
            </div>

            {/* Round 6 Q5 (R6 screen 04): "Key facts show everything; no More details
                expander." For the common open, unconverted case this is exactly the
                field list and order from R11OppRecord.png (Client, Practice,
                Estimated fee, Chance, Expected close, Type, Source, Owner) — an
                empty field is simply left out, never shown blank. Lost/On
                hold/already-converted, which no screen covers, keep plain
                equivalents of what they showed before, just without the expander. */}
            <div className="flex flex-col gap-4 lg:order-2">{rightColumn}</div>
          </div>
        </TabsContent>

        <TabsContent value="emails">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0 lg:order-1">
              <EmailsTab
                threads={emailThreads}
                linkContext={{ opportunityId: opportunity.id, organizationId: opportunity.hiringOrganizationId }}
                emailPeople={emailPeople}
                fromEmail={mailboxConnection?.emailAddress ?? null}
                mailboxConnected={Boolean(mailboxConnection)}
                defaultOpenThreadKey={thread}
              />
            </div>
            <div className="flex flex-col gap-4 lg:order-2">{rightColumn}</div>
          </div>
        </TabsContent>

        <TabsContent value="documents">
          <div className="mb-3 flex justify-end">
            <UploadDocumentDialog linkField="opportunityId" linkId={opportunity.id} />
          </div>
          {documents.length === 0 ? (
            <EmptyState title="No documents" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Category</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {documents.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell>
                      <a href={`/api/documents/${d.documentId}/download`} className="text-[var(--color-accent)]">
                        {d.document.displayName}
                      </a>
                    </TableCell>
                    <TableCell>{label(d.document.category)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
