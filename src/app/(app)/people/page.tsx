import Link from "next/link";
import { Plus, Download, Upload } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requireUser, canExport, canMutate } from "@/lib/permissions";
import { findAllPersonDuplicatePairs } from "@/lib/duplicates";
import { PageHeader } from "@/components/shell/page-header";
import { FixBanner } from "@/components/shell/fix-banner";
import { EmptyState } from "@/components/shell/states";
import { FilterPopover } from "@/components/shell/filter-popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { label } from "@/lib/labels";
import { initials } from "@/lib/utils";
import { candidatePlainStatus, isCandidateHidden, orgShortName, LIVE_MANDATE_STATUSES } from "@/lib/rules";
import { PersonDuplicateTag } from "./duplicate-tag";
import { isAiConfigured } from "@/lib/ai-config";
import { PeopleCvDropzone } from "./people-cv-dropzone";
import type { Prisma, PersonType } from "@prisma/client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "People" };

// B3 rule 3 (reused by B5 for People): hairline 0.5px #f0f2f5 dividers from
// the second column onwards, drawn in the gap between grid columns.
const DIVIDER = "border-l-[0.5px] border-l-[#f0f2f5] -ml-4 pl-4";

const TABS: { key: string; label: string; personType?: PersonType }[] = [
  { key: "all", label: "All" },
  { key: "candidates", label: "Candidates", personType: "CANDIDATE" },
  { key: "client-contacts", label: "Client Contacts", personType: "CLIENT_CONTACT" },
];

function getMulti(sp: { [key: string]: string | string[] | undefined }, key: string): string[] {
  const v = sp[key];
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

export default async function PeoplePage({ searchParams }: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const tabKey = typeof sp.tab === "string" && TABS.some((t) => t.key === sp.tab) ? sp.tab : "all";
  const tab = TABS.find((t) => t.key === tabKey)!;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const take = Math.max(25, Number(sp.take) || 25);
  const typeFilter = getMulti(sp, "type");
  const statusFilter = getMulti(sp, "status");

  const fix = typeof sp.fix === "string" ? sp.fix : undefined;

  const where: Prisma.PersonWhereInput = { workspaceId: user.workspaceId, archivedAt: null };
  if (tab.personType) where.personTypes = { has: tab.personType };
  if (typeFilter.length > 0) where.personTypes = { hasSome: typeFilter as PersonType[] };
  if (fix === "no-employment") {
    where.personTypes = { has: "CANDIDATE" };
    where.employmentHistories = { none: {} };
  }
  if (q) {
    where.OR = [
      { firstName: { contains: q, mode: "insensitive" } },
      { lastName: { contains: q, mode: "insensitive" } },
      { primaryEmail: { contains: q, mode: "insensitive" } },
      { headlineOverride: { contains: q, mode: "insensitive" } },
    ];
  }

  if (statusFilter.length > 0) where.relationshipStatus = { in: statusFilter as Prisma.PersonWhereInput["relationshipStatus"] extends { in?: infer T } | undefined ? T : never };

  const [allForCounts, duplicates, people] = await Promise.all([
    prisma.person.findMany({
      where: { workspaceId: user.workspaceId, archivedAt: null },
      select: { id: true, personTypes: true, relationshipStatus: true },
    }),
    findAllPersonDuplicatePairs(user.workspaceId),
    prisma.person.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      take: take + 1,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        personTypes: true,
        relationshipStatus: true,
        headlineOverride: true,
        relationshipOwner: { select: { firstName: true, lastName: true } },
        currentOrganizationOverride: { select: { name: true } },
        candidateProfile: { select: { lookingStatus: true } },
        employmentHistories: { where: { isCurrent: true }, select: { jobTitle: true, employerNameFallback: true, organization: { select: { name: true } } }, take: 1 },
        organizationAssociations: { where: { isCurrent: true }, select: { stakeholderRoles: true, organization: { select: { name: true } } }, take: 1 },
        candidateProcesses: {
          select: { stage: true, mandate: { select: { hiringOrganization: { select: { name: true } } } } },
          orderBy: { updatedAt: "desc" },
        },
        mandateStakeholder: { where: { mandate: { status: { in: [...LIVE_MANDATE_STATUSES] } } }, select: { mandateId: true } },
        mandatesAsHiringManager: { where: { status: { in: [...LIVE_MANDATE_STATUSES] } }, select: { id: true } },
      },
    }),
  ]);

  const tabCounts = {
    all: allForCounts.length,
    candidates: allForCounts.filter((p) => p.personTypes.includes("CANDIDATE")).length,
    "client-contacts": allForCounts.filter((p) => p.personTypes.includes("CLIENT_CONTACT")).length,
  };
  const statusCounts: Record<string, number> = {};
  for (const p of allForCounts) {
    statusCounts[p.relationshipStatus] = (statusCounts[p.relationshipStatus] ?? 0) + 1;
  }

  const peopleWithDerivedFields = people.map((p) => ({
    ...p,
    roleInHiring: p.organizationAssociations[0]?.stakeholderRoles?.[0] ? label(p.organizationAssociations[0].stakeholderRoles[0]) : null,
    searchesCount: new Set([...p.mandateStakeholder.map((s) => s.mandateId), ...p.mandatesAsHiringManager.map((m) => m.id)]).size,
  }));

  const hasMore = peopleWithDerivedFields.length > take;
  const rows = peopleWithDerivedFields.slice(0, take);
  const aiConfigured = isAiConfigured();

  const filterGroups = [
    {
      key: "type",
      label: "Type",
      options: [
        { value: "CANDIDATE", label: "Candidate", count: allForCounts.filter((p) => p.personTypes.includes("CANDIDATE")).length },
        { value: "CLIENT_CONTACT", label: "Client Contact", count: allForCounts.filter((p) => p.personTypes.includes("CLIENT_CONTACT")).length },
        { value: "INVESTOR", label: "Investor", count: allForCounts.filter((p) => p.personTypes.includes("INVESTOR")).length },
        { value: "OPERATING_PARTNER", label: "Operating Partner", count: allForCounts.filter((p) => p.personTypes.includes("OPERATING_PARTNER")).length },
      ].filter((o) => o.count > 0),
    },
    {
      key: "status",
      label: "Status",
      options: Object.entries(statusCounts).map(([value, count]) => ({ value, label: label(value), count })),
    },
  ];

  function orgNameFor(p: (typeof rows)[number]) {
    return (
      p.currentOrganizationOverride?.name ??
      p.organizationAssociations[0]?.organization.name ??
      p.employmentHistories[0]?.organization?.name ??
      p.employmentHistories[0]?.employerNameFallback ??
      null
    );
  }
  function titleFor(p: (typeof rows)[number]) {
    return p.headlineOverride?.split(",")[0] ?? p.employmentHistories[0]?.jobTitle ?? null;
  }
  function liveProcessesTextFor(p: (typeof rows)[number]) {
    const liveProcesses = p.candidateProcesses.filter((proc) => !isCandidateHidden(proc.stage) && proc.stage !== "PLACED");
    const latestProcess = p.candidateProcesses[0];
    if (liveProcesses.length === 1) return `1 · ${candidatePlainStatus(liveProcesses[0]!.stage).label.toLowerCase()}`;
    if (liveProcesses.length > 1) {
      return `${liveProcesses.length} · ${liveProcesses
        .slice(0, 2)
        .map((proc) => orgShortName(proc.mandate.hiringOrganization.name))
        .join(", ")}`;
    }
    if (latestProcess) return `${candidatePlainStatus(latestProcess.stage).label} · ${orgShortName(latestProcess.mandate.hiringOrganization.name)}`;
    return "";
  }

  // B5 rule 1-4: each tab has its own fixed set of columns (widths kept
  // consistent with Organisations' list, B3).
  const COLS: Record<string, string> = {
    all: "grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_160px_160px]",
    candidates: "grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_160px_minmax(0,1fr)_160px]",
    "client-contacts": "grid-cols-[minmax(0,1.8fr)_minmax(0,1.2fr)_160px_120px_160px]",
  };
  const gridColsClass = COLS[tabKey]!;

  return (
    <PeopleCvDropzone aiConfigured={aiConfigured}>
    <div className="flex flex-col gap-6">
      <PageHeader
        title="People"
        actions={
          <>
            {canExport(user.role) ? (
              <Button variant="secondary" asChild>
                <a href="/api/export/people">
                  <Download className="h-[14px] w-[14px]" /> Export
                </a>
              </Button>
            ) : null}
            {canMutate(user.role) ? (
              <Button variant="secondary" asChild>
                <Link href="/import">
                  <Upload className="h-[14px] w-[14px]" /> Import
                </Link>
              </Button>
            ) : null}
            <Button asChild>
              <Link href="/people/new">
                <Plus className="h-[14px] w-[14px]" /> New person
              </Link>
            </Button>
          </>
        }
      />

      <div data-toolbar className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Views" className="flex gap-[3px] rounded-[4px] border border-[var(--color-line)] bg-[var(--color-card)] p-[3px]">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "all" ? "/people" : `/people?tab=${t.key}`}
              role="tab"
              className={`flex h-7 items-center gap-1.5 rounded-[4px] px-3 text-[12.5px] no-underline ${tabKey === t.key ? "bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "text-[var(--color-ink2)]"}`}
            >
              <span>{t.label}</span>
              <span className="opacity-60">{tabCounts[t.key as keyof typeof tabCounts]}</span>
            </Link>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <form action="/people" method="GET">
            {tabKey !== "all" ? <input type="hidden" name="tab" value={tabKey} /> : null}
            <label className="flex h-9 items-center gap-2 rounded-[4px] border border-[var(--color-line)] bg-[var(--color-card)] px-3.5 text-[13px] text-[var(--color-muted)]">
              <Input name="q" defaultValue={q} placeholder="Search" className="h-auto w-60 border-0 bg-transparent p-0 text-[var(--color-ink)] shadow-none focus-visible:ring-0" />
            </label>
          </form>
          <FilterPopover groups={filterGroups} selected={{ type: typeFilter, status: statusFilter }} resultCount={rows.length} resultNoun="people" />
        </div>
      </div>

      {fix === "no-employment" ? <FixBanner label="Candidates without employment history" clearHref="/people" /> : null}

      {rows.length === 0 ? (
        <EmptyState
          title="No people found"
          action={
            <Button asChild size="sm" className="mt-2">
              <Link href="/people/new">
                <Plus className="h-4 w-4" /> New person
              </Link>
            </Button>
          }
        />
      ) : (
        <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
          <div className={`sticky top-0 z-10 grid ${gridColsClass} gap-4 rounded-t-[6px] border-b border-[var(--color-line)] bg-[var(--color-card)] px-5 py-2.5 text-xs text-[var(--color-muted)]`}>
            <span>Name</span>
            <span className={DIVIDER}>Organisation</span>
            {tabKey === "all" ? (
              <>
                <span className={DIVIDER}>Type</span>
                <span className={DIVIDER}>Owner</span>
              </>
            ) : tabKey === "candidates" ? (
              <>
                <span className={DIVIDER}>Availability</span>
                <span className={DIVIDER}>Live processes</span>
                <span className={DIVIDER}>Owner</span>
              </>
            ) : (
              <>
                <span className={DIVIDER}>Role in hiring</span>
                <span className={DIVIDER}>Searches</span>
                <span className={DIVIDER}>Owner</span>
              </>
            )}
          </div>
          {rows.map((p) => {
            const isCandidate = p.personTypes.includes("CANDIDATE");
            const dup = duplicates.get(p.id);
            const orgName = orgNameFor(p);
            const title = titleFor(p);
            const owner = p.relationshipOwner ? `${p.relationshipOwner.firstName} ${p.relationshipOwner.lastName}` : "Unowned";

            return (
              <div key={p.id} className={`grid ${gridColsClass} items-center gap-4 border-b border-[var(--color-line)] px-5 py-3 text-[13.5px] last:border-b-0`}>
                <Link href={`/people/${p.id}`} className="flex min-w-0 items-start gap-3 text-[var(--color-ink)] no-underline">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--color-chip)] text-[11px] font-semibold text-[var(--color-ink2)]">
                    {initials(p.firstName, p.lastName)}
                  </span>
                  <span className="min-w-0">
                    <span className="block">
                      {p.firstName} {p.lastName}
                    </span>
                    <span className="block text-xs text-[var(--color-muted)]">{title ?? ""}</span>
                  </span>
                </Link>
                <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{orgName ?? ""}</span>

                {tabKey === "all" ? (
                  <>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{dup ? <PersonDuplicateTag personId={p.id} survivorId={dup.survivorId} survivorName={dup.survivorName} /> : isCandidate ? "Candidate" : "Client Contact"}</span>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{owner}</span>
                  </>
                ) : tabKey === "candidates" ? (
                  <>
                    <span className={DIVIDER}>
                      {dup ? <PersonDuplicateTag personId={p.id} survivorId={dup.survivorId} survivorName={dup.survivorName} /> : p.candidateProfile?.lookingStatus ? <Badge>{label(p.candidateProfile.lookingStatus)}</Badge> : null}
                    </span>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{liveProcessesTextFor(p)}</span>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{owner}</span>
                  </>
                ) : (
                  <>
                    <span className={DIVIDER}>{dup ? <PersonDuplicateTag personId={p.id} survivorId={dup.survivorId} survivorName={dup.survivorName} /> : p.roleInHiring ? <Badge>{p.roleInHiring}</Badge> : null}</span>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{p.searchesCount > 0 ? `${p.searchesCount} live` : ""}</span>
                    <span className={`${DIVIDER} text-[var(--color-ink2)]`}>{owner}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between text-[13px] text-[var(--color-muted)]">
        <span>
          Showing {rows.length} of {tabCounts[tabKey as keyof typeof tabCounts]}
        </span>
        {hasMore ? (
          <Link href={`?${new URLSearchParams({ ...(tabKey !== "all" ? { tab: tabKey } : {}), ...(q ? { q } : {}), take: String(take + 25) })}`} className="text-[var(--color-ink2)] no-underline">
            Load more
          </Link>
        ) : null}
      </div>
    </div>
    </PeopleCvDropzone>
  );
}
