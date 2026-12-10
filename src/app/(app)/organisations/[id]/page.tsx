import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveRestore } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser, canViewAuditLog } from "@/lib/permissions";
import { EmptyState } from "@/components/shell/states";
import { RecordViewTracker } from "@/components/shell/record-view-tracker";
import { CreatedToast } from "@/components/shell/created-toast";
import { restoreRecordAction } from "@/lib/delete-actions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Timeline } from "@/components/ui/timeline";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { label } from "@/lib/labels";
import { countryName } from "@/lib/iso";
import { formatMoneyCompact, formatConvertedMoney, convertedLabel } from "@/lib/utils";
import { normalizeExchangeRates, convertedTotal } from "@/lib/currency";
import { getOrganizationTimeline } from "@/lib/timeline";
import { formatMonthYear, formatDate, formatDateTime, formatRelativeShort } from "@/lib/datetime";
import { curatedStrategyLabel } from "@/lib/investor-strategy";
import { LIVE_MANDATE_STATUSES, OPEN_OPPORTUNITY_STAGES, mandateStatusLabel } from "@/lib/rules";
import { UploadDocumentDialog } from "../../documents/upload-document-dialog";
import { LogActivityDialog } from "../../activities/log-activity-dialog";
import { OrganisationOverflowMenu } from "./organisation-overflow-menu";

/** R6 screens 01/02 — the header's type tag uses the full sentence-case words from the form's own "What is it" toggle, not the shorter "PE Fund" label used elsewhere. */
const ORG_TYPE_TAG_LABEL: Record<string, string> = {
  PE_FUND: "Private equity fund",
  PORTFOLIO_COMPANY: "Portfolio company",
  OTHER_COMPANY: "Other company",
};

const REGION_LABEL: Record<string, string> = {
  UNITED_KINGDOM: "United Kingdom",
  DACH: "DACH",
  BENELUX: "Benelux",
  NORDICS: "Nordics",
  MIDDLE_EAST: "Middle East",
};

function monthsSince(date: Date) {
  return Math.round((Date.now() - date.getTime()) / (30.44 * 24 * 60 * 60 * 1000));
}

/** A label/value row that simply doesn't render when the value is empty -- R6 screen 01/02: "empty values are left out, not shown as £0." */
function FactRow({ label: rowLabel, value }: { label: string; value: string }) {
  if (!value) return null;
  return (
    <div className="flex justify-between gap-3 border-t border-[var(--color-line)] py-2 text-[13px]">
      <span className="text-[var(--color-muted)]">{rowLabel}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

function FactCard({ title, editHref, children }: { title: string; editHref?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="p-4 pb-2">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-sm font-medium">{title}</h3>
          {editHref ? (
            <Link href={editHref} className="text-[13px] text-[var(--color-ink2)] no-underline">
              Edit
            </Link>
          ) : null}
        </div>
        <dl className="mt-1 flex flex-col">{children}</dl>
      </CardContent>
    </Card>
  );
}

function moneyRange(min: unknown, max: unknown, currency: string | null | undefined) {
  const hasMin = min !== null && min !== undefined && Number(min) > 0;
  const hasMax = max !== null && max !== undefined && Number(max) > 0;
  if (hasMin && hasMax) return `${formatMoneyCompact(min, currency)} to ${formatMoneyCompact(max, currency)}`;
  if (hasMin) return `${formatMoneyCompact(min, currency)}+`;
  if (hasMax) return `Up to ${formatMoneyCompact(max, currency)}`;
  return "";
}

function employeeRange(min: number | null, max: number | null) {
  if (min && max) return `${min.toLocaleString("en-GB")} to ${max.toLocaleString("en-GB")}`;
  if (min) return `${min.toLocaleString("en-GB")}+`;
  if (max) return `Up to ${max.toLocaleString("en-GB")}`;
  return "";
}

type LeadershipRow = { personId: string; name: string; jobTitle: string; since: Date | null };

function LeadershipTable({ rows, organizationId }: { rows: LeadershipRow[]; organizationId: string }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        title="No people linked"
        action={
          <Button asChild size="sm">
            <Link href={`/people/new?organizationId=${organizationId}`}>Add person</Link>
          </Button>
        }
      />
    );
  }
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Person</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Since</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.personId}>
            <TableCell>
              <Link href={`/people/${r.personId}`} className="text-[var(--color-accent)]">
                {r.name}
              </Link>
            </TableCell>
            <TableCell>{r.jobTitle}</TableCell>
            <TableCell>{r.since ? formatMonthYear(r.since).replace(/^[A-Za-z]+ /, "") : ""}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default async function OrganizationDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const [org, workspace] = await Promise.all([
    prisma.organization.findFirst({
      where: { id, workspaceId: user.workspaceId },
      include: {
        relationshipOwner: true,
        sectors: { include: { sector: true } },
        investorStrategies: { include: { strategy: true } },
        relationshipsAsSource: { include: { targetOrganization: { include: { sectors: { include: { sector: true } } } } }, orderBy: { createdAt: "desc" } },
        relationshipsAsTarget: { include: { sourceOrganization: true }, orderBy: { createdAt: "desc" } },
      },
    }),
    prisma.workspace.findUniqueOrThrow({ where: { id: user.workspaceId }, select: { defaultCurrency: true, exchangeRatesToGbp: true } }),
  ]);
  if (!org) notFound();

  const displayCurrency = workspace.defaultCurrency;
  const ratesToGbp = normalizeExchangeRates(workspace.exchangeRatesToGbp);

  const [timeline, opportunities, mandates, documents, auditLogs, users, currentEmployees] = await Promise.all([
    getOrganizationTimeline(org.id, user.id, user.role),
    prisma.opportunity.findMany({ where: { hiringOrganizationId: org.id, archivedAt: null }, orderBy: { updatedAt: "desc" } }),
    prisma.mandate.findMany({ where: { hiringOrganizationId: org.id, archivedAt: null }, orderBy: { updatedAt: "desc" } }),
    prisma.documentOrganization.findMany({ where: { organizationId: org.id }, include: { document: true } }),
    canViewAuditLog(user.role)
      ? prisma.auditLog.findMany({ where: { entityType: "Organization", entityId: org.id }, include: { actor: true }, orderBy: { timestamp: "desc" }, take: 50 })
      : Promise.resolve([]),
    prisma.user.findMany({ where: { workspaceId: user.workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } }),
    // Round 10 item 7: "Nadia Hassan is at Stonebridge" but didn't show -- her
    // employment was logged with the employer typed as free text
    // (employerNameFallback) rather than picked from the CRM, so the old
    // organizationId-only match missed her. Matching the free text against
    // this organisation's own name as a fallback catches that without
    // touching any data.
    prisma.employmentHistory.findMany({
      where: {
        isCurrent: true,
        OR: [{ organizationId: org.id }, { employerNameFallback: { equals: org.name, mode: "insensitive" } }],
      },
      include: { person: true },
      orderBy: { startDate: "asc" },
    }),
  ]);

  const liveMandates = mandates.filter((m) => (LIVE_MANDATE_STATUSES as readonly string[]).includes(m.status));
  const openOpportunitiesForOrg = opportunities.filter((o) => (OPEN_OPPORTUNITY_STAGES as string[]).includes(o.stage));
  const placementFees = await prisma.placement.findMany({ where: { hiringOrganizationId: org.id }, select: { feeAmount: true, feeCurrency: true } });
  const feesWithClient = convertedTotal(
    placementFees.filter((p) => p.feeAmount).map((p) => ({ amount: Number(p.feeAmount), currency: p.feeCurrency })),
    displayCurrency,
    ratesToGbp,
  );
  const lastActivity = timeline[0];

  const leadershipRows: LeadershipRow[] = currentEmployees.map((e) => ({
    personId: e.personId,
    name: `${e.person.firstName} ${e.person.lastName}`,
    jobTitle: e.jobTitle,
    since: e.startDate,
  }));

  // Fund-only: this fund's own portfolio, with each company's sector,
  // live mandate or most recent placement for "Our work" (R6 screen 01).
  const portfolioRelationships = org.type === "PE_FUND" ? org.relationshipsAsSource.filter((r) => r.targetOrganization.type === "PORTFOLIO_COMPANY") : [];
  const portcoIds = portfolioRelationships.map((r) => r.targetOrganizationId);
  const [portcoLiveMandates, portcoPlacements] =
    portcoIds.length > 0
      ? await Promise.all([
          prisma.mandate.findMany({
            where: { archivedAt: null, status: { in: [...LIVE_MANDATE_STATUSES] }, OR: [{ hiringOrganizationId: { in: portcoIds } }, { portfolioCompanyId: { in: portcoIds } }] },
            select: { title: true, hiringOrganizationId: true, portfolioCompanyId: true },
          }),
          prisma.placement.findMany({
            where: { hiringOrganizationId: { in: portcoIds }, status: { not: "FELL_THROUGH" } },
            orderBy: { placementDate: "desc" },
            select: { hiringOrganizationId: true, placementDate: true, mandate: { select: { title: true } } },
          }),
        ])
      : [[], []];
  function ourWorkFor(portcoId: string): { text: string; live: boolean } | null {
    const liveMandate = portcoLiveMandates.find((m) => m.hiringOrganizationId === portcoId || m.portfolioCompanyId === portcoId);
    if (liveMandate) return { text: `${liveMandate.title} search live`, live: true };
    const placement = portcoPlacements.find((p) => p.hiringOrganizationId === portcoId);
    if (placement) return { text: `Placed ${placement.mandate.title} ${formatDate(placement.placementDate).slice(-4)}`, live: false };
    return null;
  }

  // Portfolio-company-only: its owning fund and co-investors (O8/O11 — replaces
  // the old Ownership/Investment thesis/Other companies these investors own blocks).
  const ownedByRel = org.type === "PORTFOLIO_COMPANY" ? org.relationshipsAsTarget.find((r) => r.type === "CURRENT_INVESTOR_IN" && !r.exitDate) : undefined;

  const factCardTitle = org.type === "PE_FUND" ? "Fund" : "Ownership";

  return (
    <div className="flex flex-col gap-6">
      <RecordViewTracker type="organization" id={org.id} label={org.name} meta={label(org.type)} href={`/organisations/${org.id}`} />
      <CreatedToast />

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="text-[13px] text-[var(--color-muted)]">
            <Link href="/organisations" className="text-[var(--color-muted)] no-underline">
              Organisations
            </Link>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="m-0 text-[26px] font-light leading-tight tracking-[-0.01em]">{org.name}</h1>
            <Badge tone="neutral">{ORG_TYPE_TAG_LABEL[org.type] ?? label(org.type)}</Badge>
            {org.archivedAt ? <Badge tone="neutral">Archived</Badge> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13.5px] text-[var(--color-ink2)]">
            {[org.hqCity, org.hqCountryCode ? countryName(org.hqCountryCode) : null].filter(Boolean).length > 0 ? (
              <span>{[org.hqCity, org.hqCountryCode ? countryName(org.hqCountryCode) : null].filter(Boolean).join(", ")}</span>
            ) : null}
            {org.website ? (
              <>
                <span className="text-[var(--color-muted)]">·</span>
                <a href={org.website} target="_blank" rel="noreferrer" className="text-[var(--color-ink2)]">
                  {org.website.replace(/^https?:\/\//, "")}
                </a>
              </>
            ) : null}
            {ownedByRel ? (
              <>
                <span className="text-[var(--color-muted)]">·</span>
                <span>
                  Owned by{" "}
                  <Link href={`/organisations/${ownedByRel.sourceOrganizationId}`} className="text-[var(--color-ink2)]">
                    {ownedByRel.sourceOrganization.name}
                  </Link>
                  {ownedByRel.fundVehicleName ? ` · ${ownedByRel.fundVehicleName}` : ""}
                </span>
              </>
            ) : org.relationshipOwner ? (
              <>
                <span className="text-[var(--color-muted)]">·</span>
                <span>
                  Owner {org.relationshipOwner.firstName} {org.relationshipOwner.lastName}
                </span>
              </>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <LogActivityDialog users={users} currentUserId={user.id} linkContext={{ organizationId: org.id, label: org.name }} trigger="Add call notes" defaultType="CALL" />
          <Button asChild>
            <Link href={`/opportunities/new?organizationId=${org.id}`}>New opportunity</Link>
          </Button>
          <OrganisationOverflowMenu organizationId={org.id} organizationName={org.name} />
        </div>
      </header>

      <div className="flex flex-wrap items-start gap-4">
        <div className="flex min-w-0 flex-[2_1_540px] flex-col gap-4">
          <Tabs defaultValue={org.type === "PE_FUND" ? "portfolio" : org.type === "PORTFOLIO_COMPANY" ? "leadership" : "timeline"}>
            <TabsList>
              {org.type === "PE_FUND" ? <TabsTrigger value="portfolio">Portfolio</TabsTrigger> : null}
              {org.type === "PORTFOLIO_COMPANY" ? <TabsTrigger value="leadership">Leadership</TabsTrigger> : null}
              {org.type === "PE_FUND" ? <TabsTrigger value="people">People</TabsTrigger> : null}
              <TabsTrigger value="timeline">Timeline</TabsTrigger>
              <TabsTrigger value="opportunities">Opportunities and mandates</TabsTrigger>
              <TabsTrigger value="documents">Documents</TabsTrigger>
              {canViewAuditLog(user.role) ? <TabsTrigger value="audit">Audit</TabsTrigger> : null}
            </TabsList>

            {org.type === "PE_FUND" ? (
              <TabsContent value="portfolio" className="flex flex-col gap-6">
                <div>
                  {portfolioRelationships.length === 0 ? (
                    <EmptyState
                      title="No portfolio companies"
                      action={
                        <Button asChild size="sm">
                          <Link href="/organisations/new">Add</Link>
                        </Button>
                      }
                    />
                  ) : (
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Portfolio company</TableHead>
                          <TableHead>Sector</TableHead>
                          <TableHead>Invested</TableHead>
                          <TableHead>Our work</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {portfolioRelationships.map((r) => {
                          const work = ourWorkFor(r.targetOrganizationId);
                          return (
                            <TableRow key={r.id}>
                              <TableCell>
                                <Link href={`/organisations/${r.targetOrganizationId}`} className="text-[var(--color-accent)]">
                                  {r.targetOrganization.name}
                                </Link>
                              </TableCell>
                              <TableCell>{r.targetOrganization.sectors[0]?.sector.name ?? ""}</TableCell>
                              <TableCell>{r.investmentDate ? formatMonthYear(r.investmentDate) : ""}</TableCell>
                              <TableCell>{work ? <Badge tone={work.live ? "info" : "neutral"}>{work.text}</Badge> : ""}</TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  )}
                </div>
                <div>
                  <h2 className="m-0 mb-2 text-base font-medium">People</h2>
                  <LeadershipTable rows={leadershipRows} organizationId={org.id} />
                </div>
              </TabsContent>
            ) : null}

            {org.type === "PORTFOLIO_COMPANY" ? (
              <TabsContent value="leadership" className="flex flex-col gap-6">
                <LeadershipTable rows={leadershipRows} organizationId={org.id} />
                <div>
                  <h3 className="m-0 mb-2 text-sm font-medium">Recent</h3>
                  <Timeline items={timeline.slice(0, 2)} emptyLabel="Nothing logged yet." />
                </div>
              </TabsContent>
            ) : null}

            {org.type === "PE_FUND" ? (
              <TabsContent value="people">
                <LeadershipTable rows={leadershipRows} organizationId={org.id} />
              </TabsContent>
            ) : null}

            <TabsContent value="timeline">
              <Timeline items={timeline} emptyLabel="Nothing logged yet." />
            </TabsContent>

            <TabsContent value="opportunities">
              {liveMandates.length === 0 && openOpportunitiesForOrg.length === 0 ? (
                <EmptyState title="No opportunities or mandates" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>Title</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {liveMandates.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Badge tone="neutral">Mandate</Badge>
                        </TableCell>
                        <TableCell>
                          <Link href={`/mandates/${m.id}`} className="text-[var(--color-accent)]">
                            {m.title}
                          </Link>
                        </TableCell>
                        <TableCell>{mandateStatusLabel(m.status)}</TableCell>
                      </TableRow>
                    ))}
                    {openOpportunitiesForOrg.map((o) => (
                      <TableRow key={o.id}>
                        <TableCell>
                          <Badge tone="neutral">Opportunity</Badge>
                        </TableCell>
                        <TableCell>
                          <Link href={`/opportunities/${o.id}`} className="text-[var(--color-accent)]">
                            {o.potentialRoleTitle ?? o.name}
                          </Link>
                        </TableCell>
                        <TableCell>{label(o.stage)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            <TabsContent value="documents">
              <div className="mb-3 flex justify-end">
                <UploadDocumentDialog linkField="organizationId" linkId={org.id} />
              </div>
              {documents.length === 0 ? (
                <EmptyState title="No documents" />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Name</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Uploaded</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {documents.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell>
                          <a href={`/api/documents/${d.documentId}/download`} className="text-[var(--color-accent)]">
                            {d.document.displayName}
                          </a>
                          {d.document.restricted ? (
                            <Badge tone="warning" className="ml-2">
                              Restricted
                            </Badge>
                          ) : null}
                        </TableCell>
                        <TableCell>{label(d.document.category)}</TableCell>
                        <TableCell>{formatDate(d.document.uploadedAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </TabsContent>

            {canViewAuditLog(user.role) ? (
              <TabsContent value="audit">
                {auditLogs.length === 0 ? (
                  <EmptyState title="No audit history" />
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Action</TableHead>
                        <TableHead>Actor</TableHead>
                        <TableHead>Timestamp</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {auditLogs.map((a) => (
                        <TableRow key={a.id}>
                          <TableCell>{label(a.action)}</TableCell>
                          <TableCell>{a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : "System"}</TableCell>
                          <TableCell>{formatDateTime(a.timestamp)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </TabsContent>
            ) : null}
          </Tabs>
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <FactCard title={factCardTitle} editHref={`/organisations/${org.id}/edit`}>
            {org.type === "PE_FUND" ? (
              <>
                <FactRow label="Strategy" value={org.investorStrategies.map((s) => curatedStrategyLabel(s.strategy.name)).join(", ")} />
                <FactRow label="Assets" value={formatMoneyCompact(org.aumAmount, org.aumCurrency)} />
                <FactRow
                  label="Current fund"
                  value={[org.currentFundName, org.fundVintageYear ? String(org.fundVintageYear) : ""].filter(Boolean).join(" · ")}
                />
                <FactRow label="Fund size" value={formatMoneyCompact(org.fundSizeAmount, org.fundSizeCurrency)} />
                <FactRow label="Equity cheque" value={moneyRange(org.typicalMinEquityChequeAmount, org.typicalMaxEquityChequeAmount, org.typicalMinEquityChequeCurrency ?? org.typicalMaxEquityChequeCurrency)} />
                <FactRow label="Invests in" value={org.investmentRegions.map((r) => REGION_LABEL[r] ?? label(r)).join(", ")} />
                <FactRow label="Offices" value={org.countriesOfOperation.map((c) => countryName(c)).join(", ")} />
                <FactRow label="Sectors" value={org.sectors.map((s) => s.sector.name).join(", ")} />
              </>
            ) : (
              <>
                <FactRow
                  label="Owned by"
                  value={ownedByRel ? ownedByRel.sourceOrganization.name : ""}
                />
                <FactRow label="Fund vehicle" value={ownedByRel?.fundVehicleName ?? ""} />
                <FactRow label="Deal type" value={ownedByRel?.dealType ? label(ownedByRel.dealType) : ""} />
                <FactRow label="Ownership" value={ownedByRel?.ownershipLevel ? label(ownedByRel.ownershipLevel) : ""} />
                <FactRow label="Invested" value={ownedByRel?.investmentDate ? formatMonthYear(ownedByRel.investmentDate) : ""} />
                <FactRow label="Into hold" value={ownedByRel?.investmentDate ? `${monthsSince(ownedByRel.investmentDate)} months` : ""} />
                <FactRow label="Expected exit" value={org.likelyExitWindow ?? ""} />
              </>
            )}
          </FactCard>

          {org.type === "PE_FUND" ? (
            <Card>
              <CardContent className="p-4 pb-2">
                <h3 className="m-0 text-sm font-medium">With us</h3>
                <dl className="mt-1 flex flex-col">
                  <FactRow label="Status" value={label(org.status)} />
                  <FactRow label="Live mandates" value={String(liveMandates.length)} />
                  <FactRow label={convertedLabel("Fees to date", feesWithClient.approx, displayCurrency)} value={feesWithClient.amount > 0 ? formatConvertedMoney(feesWithClient.amount, feesWithClient.approx, displayCurrency) : ""} />
                  <FactRow label="Last contact" value={lastActivity ? formatRelativeShort(lastActivity.date) : ""} />
                </dl>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-4 pb-2">
                <h3 className="m-0 text-sm font-medium">Company</h3>
                <dl className="mt-1 flex flex-col">
                  <FactRow label="Sector" value={org.sectors[0]?.sector.name ?? ""} />
                  <FactRow label="Revenue" value={formatMoneyCompact(org.revenueAmount, org.revenueCurrency)} />
                  <FactRow label="EBITDA" value={formatMoneyCompact(org.ebitdaAmount, org.ebitdaCurrency)} />
                  <FactRow label="Employees" value={employeeRange(org.employeeCountMin, org.employeeCountMax)} />
                </dl>
              </CardContent>
            </Card>
          )}

          {user.role === "ADMIN" && org.archivedAt ? (
            <form action={() => restoreRecordAction("ORGANIZATION", org.id)}>
              <Button type="submit" variant="secondary" className="w-full">
                <ArchiveRestore className="h-[14px] w-[14px]" /> Restore
              </Button>
            </form>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
