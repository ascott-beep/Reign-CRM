import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { PageHeader } from "@/components/shell/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { label, INTELLIGENCE_CONFIDENCE_LABEL } from "@/lib/labels";
import { formatShortDate } from "@/lib/datetime";
import { signalHeadline, deriveRoleFromSignal, displayHeadline } from "@/lib/intelligence-signal";
import { PRACTICE_LABEL } from "@/lib/practices";
import { ConvertToOpportunityButton } from "./convert-to-opportunity-button";
import { DismissSignalButton } from "./dismiss-signal-button";
import { SignalMoreMenu } from "./signal-more-menu";
import { EditSignalLink } from "./edit-signal-link";
import type { Metadata } from "next";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const item = await prisma.intelligenceItem.findUnique({ where: { id }, select: { title: true } });
  return { title: item?.title ?? "Signal" };
}

/**
 * Round 6 Part H (I4, R6 screen 06) -- full redesign to match the picture:
 * title "Company: what happened" with the type as a sentence-case tag,
 * Dismiss / Create opportunity (main) / ⋯ actions, the summary and source
 * links, a Linked table (the company, its owner fund, people who cover it),
 * and a right-hand Signal facts card (no separate "Metadata" box, no
 * Title Case "Partially Verified" -- "How sure" instead) with an Edit link.
 */
export default async function IntelligenceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  const item = await prisma.intelligenceItem.findFirst({
    where: { id, workspaceId: user.workspaceId },
    include: {
      organization: { select: { id: true, name: true, type: true } },
      owner: true,
      createdBy: true,
      sourcePerson: true,
      convertedOpportunity: { select: { id: true } },
      sources: { select: { id: true, url: true, title: true } },
    },
  });
  if (!item) notFound();

  const canConvert = (item.commercialRelevance === "HIGH" || item.commercialRelevance === "IMMEDIATE") && !item.convertedOpportunityId;

  // Round 6 Part H (I4): the Linked table's "owner fund" and "covers this
  // company" rows -- the same CURRENT_INVESTOR_IN relationship and
  // ClientContactCoveredOrganization lookups getOpportunityDraftFromSignalAction
  // already uses for the Create opportunity dialog's own client-from-signal fill.
  const [ownerFund, coveringPeople] = await Promise.all([
    item.organization.type === "PORTFOLIO_COMPANY"
      ? prisma.organizationRelationship.findFirst({
          where: { targetOrganizationId: item.organization.id, type: "CURRENT_INVESTOR_IN", investmentStatus: { in: ["CURRENT", "ANNOUNCED"] } },
          orderBy: { investmentDate: "desc" },
          select: { sourceOrganization: { select: { id: true, name: true } } },
        })
      : Promise.resolve(null),
    prisma.person.findMany({
      where: { workspaceId: user.workspaceId, archivedAt: null, clientContactProfile: { coveredPortfolioCompanies: { some: { organizationId: item.organization.id } } } },
      select: { id: true, firstName: true, lastName: true },
      take: 5,
    }),
  ]);

  const headline = signalHeadline(displayHeadline(item.title, item.details), item.organization.name);
  const practice = deriveRoleFromSignal(item.title, item.details)?.practice;

  // DismissDialog (shared with the review queue) and the Create opportunity
  // dialog both take this same shape.
  const dialogItem = {
    id: item.id,
    title: item.title,
    type: item.type,
    confidence: item.confidence,
    dateReceived: item.dateReceived,
    dismissReason: item.dismissReason,
    dismissedAt: item.dismissedAt,
    organization: { id: item.organization.id, name: item.organization.name },
    sourcePerson: item.sourcePerson ? { id: item.sourcePerson.id, firstName: item.sourcePerson.firstName, lastName: item.sourcePerson.lastName } : null,
    sourceUrl: item.sourceUrl,
    details: item.details,
    sources: item.sources,
  };

  return (
    <div>
      <PageHeader
        title={
          <div className="flex items-center gap-2">
            {item.organization.name}: {headline}
            <Badge tone="neutral">{label(item.type)}</Badge>
          </div>
        }
        description={
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
            <Link href={`/organisations/${item.organization.id}`} className="text-[var(--color-accent)]">
              {item.organization.name}
            </Link>
            {ownerFund ? (
              <>
                <span>·</span>
                <span>
                  owned by{" "}
                  <Link href={`/organisations/${ownerFund.sourceOrganization.id}`} className="text-[var(--color-accent)]">
                    {ownerFund.sourceOrganization.name}
                  </Link>
                </span>
              </>
            ) : null}
            <span>·</span>
            <span>
              Logged by {item.createdBy.firstName} {item.createdBy.lastName}
            </span>
            <span>·</span>
            <span>{formatShortDate(item.dateReceived)}</span>
          </div>
        }
        actions={
          <>
            <DismissSignalButton item={dialogItem} />
            {canConvert ? (
              <ConvertToOpportunityButton item={item} />
            ) : item.convertedOpportunityId ? (
              <Button variant="secondary" asChild>
                <Link href={`/opportunities/${item.convertedOpportunityId}`}>View opportunity</Link>
              </Button>
            ) : null}
            <SignalMoreMenu item={item} />
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card>
            <CardContent className="flex flex-col gap-3 pt-4">
              <p className="whitespace-pre-wrap text-sm text-[var(--color-ink)]">{item.details || ""}</p>
              {item.sources.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {item.sources.map((s) => (
                    <a
                      key={s.id}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-[4px] bg-[var(--color-chip)] px-2.5 py-1 text-[12.5px] text-[var(--color-ink2)] hover:text-[var(--color-accent)]"
                    >
                      {s.title || new URL(s.url).hostname.replace(/^www\./, "")}
                    </a>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-[var(--color-ink)]">Linked</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Record</TableHead>
                  <TableHead>Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow>
                  <TableCell>
                    <Link href={`/organisations/${item.organization.id}`} className="text-[var(--color-accent)]">
                      {item.organization.name}
                    </Link>
                  </TableCell>
                  <TableCell>{label(item.organization.type)}</TableCell>
                </TableRow>
                {ownerFund ? (
                  <TableRow>
                    <TableCell>
                      <Link href={`/organisations/${ownerFund.sourceOrganization.id}`} className="text-[var(--color-accent)]">
                        {ownerFund.sourceOrganization.name}
                      </Link>
                    </TableCell>
                    <TableCell>Owner</TableCell>
                  </TableRow>
                ) : null}
                {coveringPeople.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <Link href={`/people/${p.id}`} className="text-[var(--color-accent)]">
                        {p.firstName} {p.lastName}
                      </Link>
                    </TableCell>
                    <TableCell>Covers this company</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>

        <Card>
          <CardContent className="pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[var(--color-ink)]">Signal</h3>
              <EditSignalLink item={item} />
            </div>
            <dl className="grid grid-cols-1 gap-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Type</dt>
                <dd>{label(item.type)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">How sure</dt>
                <dd>{INTELLIGENCE_CONFIDENCE_LABEL[item.confidence]}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Relevance</dt>
                <dd>{label(item.commercialRelevance)}</dd>
              </div>
              {practice ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-[var(--color-ink-subtle)]">Practice</dt>
                  <dd>{PRACTICE_LABEL[practice]}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-2">
                <dt className="text-[var(--color-ink-subtle)]">Status</dt>
                <dd>{label(item.reviewState)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
