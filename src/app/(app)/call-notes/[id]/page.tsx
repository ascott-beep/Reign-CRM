import { notFound } from "next/navigation";
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { Button } from "@/components/ui/button";
import { CallReviewClient } from "../review-client";
import { buildCallDisplayMeta } from "../call-review-meta";

export default async function CallNoteReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;

  // This page is only ever linked to with an AI key on (Read call / the
  // batch page's Review button) -- nothing without a key should be able to
  // reach it either, even by guessing a draft id, so it's guarded here too,
  // the same "hide unless configured" rule as everything else AI-gated.
  if (!isAiConfigured()) notFound();

  const draft = await prisma.callNoteDraft.findFirst({ where: { id, workspaceId: user.workspaceId } });
  if (!draft) notFound();

  if (draft.status === "SAVED") {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-[var(--color-ink-subtle)]">This call has already been saved.</p>
        <Button asChild variant="secondary">
          <Link href="/call-notes">Back to call notes</Link>
        </Button>
      </div>
    );
  }

  const [{ recordLabel, metaLine, isClientCall }, opportunity, mandate, withPeople] = await Promise.all([
    buildCallDisplayMeta({
      recordContext: { personId: draft.personId, opportunityId: draft.opportunityId, mandateId: draft.mandateId },
      withPersonIds: draft.withPersonIds,
      occurredAt: draft.occurredAt,
      currentUserFullName: `${user.firstName} ${user.lastName}`,
    }),
    draft.opportunityId ? prisma.opportunity.findUnique({ where: { id: draft.opportunityId }, select: { id: true } }) : Promise.resolve(null),
    draft.mandateId ? prisma.mandate.findUnique({ where: { id: draft.mandateId }, select: { id: true } }) : Promise.resolve(null),
    draft.withPersonIds.length > 0 ? prisma.person.findMany({ where: { id: { in: draft.withPersonIds } }, select: { id: true } }) : Promise.resolve([]),
  ]);

  const summary = JSON.parse(draft.summaryJson || "{}");
  const rows = JSON.parse(draft.suggestionsJson || "[]");

  // Round 8 fixes: Cancel goes back to the record the call was logged
  // against, not the Call notes list -- same record the "Update
  // [recordLabel]"/"Brief" suggestion rows on this page apply to.
  const backHref = opportunity
    ? `/opportunities/${opportunity.id}`
    : mandate
      ? `/mandates/${mandate.id}`
      : draft.personId
        ? `/people/${draft.personId}`
        : withPeople[0]
          ? `/people/${withPeople[0].id}`
          : "/call-notes";

  return (
    <CallReviewClient
      draftId={draft.id}
      recordLabel={recordLabel}
      metaLine={metaLine}
      isClientCall={isClientCall}
      backHref={backHref}
      summary={{
        whatWasDiscussed: summary.whatWasDiscussed ?? "",
        situationSections: Array.isArray(summary.situationSections) ? summary.situationSections : [],
        nextSteps: Array.isArray(summary.nextSteps) ? summary.nextSteps : [],
        raw: Boolean(summary.raw),
      }}
      transcriptText={draft.transcriptText}
      rows={rows}
    />
  );
}
