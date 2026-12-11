import "server-only";
import { prisma } from "@/lib/prisma";
import { ClaudeIntelligenceProvider, generateHeadline } from "@/lib/intelligence-claude-provider";
import type { IntelligenceProvider, ResearchSignal } from "@/lib/intelligence-provider";
import { firstSentenceHeadline, summaryFromDetails, LIKELY_ROLE_SEPARATOR } from "@/lib/intelligence-signal";
import type { IntelligenceType } from "@prisma/client";

function getProvider(): IntelligenceProvider {
  return new ClaudeIntelligenceProvider();
}

/**
 * Round 2 section 5 "Watchlist: priority organisations, tracked PE funds and
 * their portfolio companies, and any company with an open opportunity or
 * mandate. Adding a company to Atlas adds it automatically." — computed on
 * the fly from criteria already on Organization/Opportunity/Mandate, so
 * nothing needs separate "add to watchlist" bookkeeping.
 */
export async function computeWatchlist(workspaceId: string) {
  return prisma.organization.findMany({
    where: {
      workspaceId,
      archivedAt: null,
      OR: [
        { accountPriority: "PRIORITY" },
        { type: "PE_FUND" },
        { relationshipsAsTarget: { some: { sourceOrganization: { type: "PE_FUND" } } } },
        { opportunitiesAsHiringOrg: { some: { archivedAt: null, stage: { notIn: ["WON", "LOST"] } } } },
        { mandatesAsHiringOrg: { some: { archivedAt: null, status: { notIn: ["FILLED", "CANCELLED"] } } } },
      ],
    },
    select: { id: true, name: true, website: true },
  });
}

/**
 * Round 4 screen 30 (R4Intel) "Watching" list -- the same on-the-fly
 * watchlist the nightly sweep already covers (computeWatchlist above), each
 * row showing how many of its signals are still waiting for review and when
 * it was last checked (its most recent IntelligenceRun).
 */
export async function getWatchlistSummary(workspaceId: string, limit = 6) {
  const watchlist = await computeWatchlist(workspaceId);
  if (watchlist.length === 0) return [];

  const [pendingCounts, lastRuns] = await Promise.all([
    prisma.intelligenceItem.groupBy({
      by: ["organizationId"],
      where: { workspaceId, archivedAt: null, reviewState: "PENDING_REVIEW", organizationId: { in: watchlist.map((w) => w.id) } },
      _count: { _all: true },
    }),
    prisma.intelligenceRun.findMany({
      where: { workspaceId, organizationId: { in: watchlist.map((w) => w.id) }, status: "SUCCEEDED" },
      orderBy: { finishedAt: "desc" },
      select: { organizationId: true, finishedAt: true },
    }),
  ]);

  const pendingByOrg = new Map(pendingCounts.map((p) => [p.organizationId, p._count._all]));
  const lastRunByOrg = new Map<string, Date>();
  for (const run of lastRuns) {
    if (run.organizationId && run.finishedAt && !lastRunByOrg.has(run.organizationId)) lastRunByOrg.set(run.organizationId, run.finishedAt);
  }

  return watchlist
    .map((org) => ({ id: org.id, name: org.name, newCount: pendingByOrg.get(org.id) ?? 0, lastCheckedAt: lastRunByOrg.get(org.id) ?? null }))
    .sort((a, b) => b.newCount - a.newCount)
    .slice(0, limit);
}

/** Dismiss reasons from past reviews, fed back into the agent's instructions so it learns what to skip. */
async function dismissContextFor(workspaceId: string, organizationId: string): Promise<string | undefined> {
  const dismissed = await prisma.intelligenceItem.findMany({
    where: { workspaceId, organizationId, reviewState: "DISMISSED" },
    orderBy: { dismissedAt: "desc" },
    take: 10,
    select: { title: true, dismissReason: true },
  });
  if (dismissed.length === 0) return undefined;
  return dismissed.map((d) => `- "${d.title}" was dismissed as ${d.dismissReason ?? "not relevant"}`).join("\n");
}

async function findMentionedPerson(workspaceId: string, name: string | undefined) {
  if (!name) return null;
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const [firstName, ...rest] = parts;
  const lastName = rest.join(" ");
  return prisma.person.findFirst({
    where: { workspaceId, firstName: { equals: firstName, mode: "insensitive" }, lastName: { equals: lastName, mode: "insensitive" } },
    select: { id: true },
  });
}

/** One company's sweep: research, then persist new signals as PENDING_REVIEW, merging same-story duplicates onto one signal's source list. */
export async function researchOrganization(workspaceId: string, organizationId: string, systemUserId: string) {
  const [org, workspace] = await Promise.all([
    prisma.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { id: true, name: true, website: true } }),
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { intelligenceSignalTypes: true } }),
  ]);
  const provider = getProvider();

  const run = await prisma.intelligenceRun.create({
    data: { workspaceId, organizationId, provider: provider.name, status: "RUNNING" },
  });

  try {
    const context = await dismissContextFor(workspaceId, organizationId);
    const { signals, costUsd } = await provider.research({ companyName: org.name, website: org.website, context, allowedTypes: workspace.intelligenceSignalTypes });

    const existingOpen = await prisma.intelligenceItem.findMany({
      where: { workspaceId, organizationId, reviewState: { in: ["PENDING_REVIEW", "ACCEPTED"] } },
      select: { id: true, title: true, details: true },
    });

    let created = 0;
    const createdItems: { id: string; title: string; type: IntelligenceType; confidence: string; sources: { url: string; title: string | null }[] }[] = [];
    for (const signal of signals as ResearchSignal[]) {
      // Merge onto an existing signal reporting the same story instead of duplicating it.
      const dup = existingOpen.find((e) => summaryFromDetails(e.details).toLowerCase() === signal.summary.trim().toLowerCase());
      if (dup) {
        if (signal.sources.length) {
          await prisma.intelligenceSource.createMany({
            data: signal.sources.map((s) => ({ intelligenceItemId: dup.id, url: s.url, title: s.title })),
          });
        }
        continue;
      }

      const mentionedPerson = await findMentionedPerson(workspaceId, signal.mentionedPersonName);
      // Round 11 Pack B fix 1 (revised): Market signals (and every other
      // signal list) show `title` as a headline, at most a couple of lines
      // -- the agent's own `summary` is often a full sentence or two, so
      // that becomes a short headline here instead, with the full summary
      // kept in `details` so nothing the agent found is lost. The headline
      // must read as a complete phrase: the summary's own first sentence
      // when that's short enough on its own, otherwise a short rewrite from
      // the same model (never a flat word-count cut, which used to slice
      // mid-sentence).
      const details = signal.likelyRole ? `${signal.summary}${LIKELY_ROLE_SEPARATOR}${signal.likelyRole}` : signal.summary;
      const headline = firstSentenceHeadline(signal.summary) ?? (await generateHeadline(signal.summary));
      const item = await prisma.intelligenceItem.create({
        data: {
          workspaceId,
          title: headline,
          organizationId,
          type: signal.type,
          confidence: signal.confidence,
          reviewState: "PENDING_REVIEW",
          sourceUrl: signal.sources[0]?.url,
          sourcePersonId: mentionedPerson?.id,
          ownerId: systemUserId,
          createdById: systemUserId,
          runId: run.id,
          details,
          sources: signal.sources.length ? { create: signal.sources.map((s) => ({ url: s.url, title: s.title })) } : undefined,
        },
        include: { sources: { select: { url: true, title: true } } },
      });
      existingOpen.push({ id: item.id, title: item.title, details: item.details });
      createdItems.push(item);
      created += 1;
    }

    await prisma.intelligenceRun.update({
      where: { id: run.id },
      data: { status: "SUCCEEDED", signalsFound: created, costUsd, finishedAt: new Date() },
    });

    return { signalsFound: created, costUsd, items: createdItems, organization: { id: org.id, name: org.name } };
  } catch (error) {
    await prisma.intelligenceRun.update({
      where: { id: run.id },
      data: { status: "FAILED", errorMessage: error instanceof Error ? error.message : String(error), finishedAt: new Date() },
    });
    throw error;
  }
}

/**
 * Round 11 Pack B fix (self-healing headline repair): re-derives the title
 * of any signal in this workspace whose title is a literal mechanical-cut
 * prefix of its own details -- left that way by an earlier version of the
 * headline fix (the flat 12-word cut) -- using the same rule a signal gets
 * at creation time: the full summary's first sentence when that's short
 * enough to stand alone as a headline, otherwise a rewrite from the model.
 * Runs as part of the hourly sweep rather than a one-off script, since this
 * is the one place in production that both runs on a schedule and already
 * has the Claude API key configured. A title that isn't a literal prefix
 * of its own details is left alone -- that's an intentionally short,
 * hand-written title, never touched. Safe to run every sweep: a row
 * already repaired no longer matches that shape, so it's skipped next
 * time, and one row's failure (e.g. a model error) doesn't stop the rest.
 */
async function repairCutHeadlines(workspaceId: string): Promise<number> {
  const candidates = await prisma.intelligenceItem.findMany({
    where: { workspaceId, title: { not: "" } },
    select: { id: true, title: true, details: true },
  });

  let repaired = 0;
  for (const item of candidates) {
    const fullSummary = summaryFromDetails(item.details);
    if (!(fullSummary.length > item.title.length && fullSummary.startsWith(item.title))) continue;
    try {
      const headline = firstSentenceHeadline(fullSummary) ?? (await generateHeadline(fullSummary));
      if (headline === item.title) continue;
      await prisma.intelligenceItem.update({ where: { id: item.id }, data: { title: headline } });
      repaired += 1;
    } catch {
      // Leave this one for the next sweep to retry rather than failing the whole repair pass.
    }
  }
  return repaired;
}

/** The daily sweep: every watchlisted company, one run each. Used by the cron and left callable per-workspace for "Research now". */
export async function runSweepForWorkspace(workspaceId: string) {
  const [workspace, watchlist] = await Promise.all([
    prisma.workspace.findUniqueOrThrow({ where: { id: workspaceId }, select: { id: true } }),
    computeWatchlist(workspaceId),
  ]);

  const repaired = await repairCutHeadlines(workspaceId).catch(() => 0);

  const systemUser = await prisma.user.findFirst({ where: { workspaceId: workspace.id, role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!systemUser) return { ran: 0, failed: 0, repaired };

  let ran = 0;
  let failed = 0;
  for (const org of watchlist) {
    try {
      await researchOrganization(workspaceId, org.id, systemUser.id);
      ran += 1;
    } catch {
      failed += 1;
    }
  }
  return { ran, failed, repaired };
}
