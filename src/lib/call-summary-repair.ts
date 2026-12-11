import "server-only";
import { prisma } from "@/lib/prisma";
import { isAiConfigured } from "@/lib/ai-config";
import { readCallTranscript } from "@/lib/call-transcript-ai";

/**
 * Round 11 Pack C (C7 item 5): mirrors timeline.tsx's own `parseCallSummary`
 * test for "does this look like the structured JSON the AI produces" --
 * anything else (null, blank, or a summary that's just the raw transcript
 * dumped in by the no-AI save path) needs repairing.
 */
function hasStructuredSummary(raw: string | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("{")) return false;
  try {
    const parsed = JSON.parse(trimmed);
    // Round 11 Pack C review (item 7): "raw: true" means the pasted text was
    // dumped straight into the summary unsummarised (misread as already a
    // prepared summary, or saved before AI was configured) -- that still
    // counts as needing repair, not as done, so it keeps getting a real AI
    // summary attempt (using the transcriptText saved alongside it) rather
    // than showing the raw dump forever.
    return Boolean(parsed && typeof parsed === "object" && "whatWasDiscussed" in parsed && !parsed.raw);
  } catch {
    return false;
  }
}

const REPAIR_INCLUDE = {
  opportunities: { include: { opportunity: { include: { hiringOrganization: true } } } },
  mandates: { include: { mandate: { include: { hiringOrganization: true } } } },
  people: { include: { person: true } },
  createdBy: true,
} as const;

async function repairOne(activityId: string): Promise<void> {
  const activity = await prisma.activity.findUniqueOrThrow({ where: { id: activityId }, include: REPAIR_INCLUDE });
  if (!activity.transcriptText?.trim()) return;

  const opportunity = activity.opportunities[0]?.opportunity ?? null;
  const mandate = activity.mandates[0]?.mandate ?? null;
  const firstPerson = activity.people[0]?.person ?? null;
  const kind: "candidate" | "client" = opportunity || mandate ? "client" : "candidate";
  const recordLabel = opportunity
    ? `${opportunity.potentialRoleTitle ?? opportunity.name} · ${opportunity.hiringOrganization.name}`
    : mandate
      ? `${mandate.title} · ${mandate.hiringOrganization.name}`
      : firstPerson
        ? `${firstPerson.firstName} ${firstPerson.lastName}`
        : "this call";

  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: activity.workspaceId }, select: { defaultCurrency: true } });

  // Round 11 Pack C review (item 1): a mandate or opportunity call keeps its
  // own currency here too -- never the workspace default while one is set.
  const summaryCurrency = (mandate ? mandate.fixedFeeCurrency ?? mandate.baseCurrency : opportunity?.estimatedFeeCurrency) || workspace.defaultCurrency;

  const read = await readCallTranscript({
    transcriptText: activity.transcriptText,
    kind,
    recordLabel,
    consultantName: `${activity.createdBy.firstName} ${activity.createdBy.lastName}`,
    occurredAtIso: activity.occurredAt.toISOString(),
    summaryCurrency,
  });

  await prisma.activity.update({ where: { id: activity.id }, data: { summary: JSON.stringify(read.summary) } });
}

/**
 * Called whenever a record's timeline is loaded (getOpportunityTimeline etc.
 * in timeline.ts) -- finds this one record's own CALL activities that are
 * missing a proper summary and fixes them in place before the timeline is
 * read, so a broken call shows a real summary the moment the record is next
 * opened, with nobody running anything by hand.
 */
export async function repairCallSummariesFor(where: { opportunityId?: string; mandateId?: string; personId?: string; organizationId?: string }): Promise<void> {
  if (!isAiConfigured()) return;
  const activities = await prisma.activity.findMany({
    where: {
      type: "CALL",
      transcriptText: { not: null },
      ...(where.opportunityId ? { opportunities: { some: { opportunityId: where.opportunityId } } } : {}),
      ...(where.mandateId ? { mandates: { some: { mandateId: where.mandateId } } } : {}),
      ...(where.personId ? { people: { some: { personId: where.personId } } } : {}),
      ...(where.organizationId ? { organizations: { some: { organizationId: where.organizationId } } } : {}),
    },
    select: { id: true, summary: true },
  });
  const broken = activities.filter((a) => !hasStructuredSummary(a.summary));
  for (const a of broken) {
    await repairOne(a.id).catch((err) => {
      // Leave it for the next time this record is opened, or the next hourly sweep -- never block the page on a failed repair.
      console.error(`[call-summary-repair] activity ${a.id} failed to repair:`, err);
    });
  }
}

/**
 * Called from the existing hourly sweep cron (api/cron/intelligence-sweep) --
 * a workspace-wide safety net for any call that nobody has opened the
 * record for yet. Capped per run so one sweep can't run away with cost.
 */
export async function repairAllMissingCallSummaries(limit = 20): Promise<number> {
  if (!isAiConfigured()) return 0;
  const activities = await prisma.activity.findMany({
    where: { type: "CALL", transcriptText: { not: null } },
    select: { id: true, summary: true },
    take: 500,
  });
  const broken = activities.filter((a) => !hasStructuredSummary(a.summary)).slice(0, limit);
  let repaired = 0;
  for (const a of broken) {
    try {
      await repairOne(a.id);
      repaired += 1;
    } catch (err) {
      // Try again next sweep.
      console.error(`[call-summary-repair] activity ${a.id} failed to repair:`, err);
    }
  }
  return repaired;
}
