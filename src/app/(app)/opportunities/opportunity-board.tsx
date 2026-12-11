"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor } from "@dnd-kit/modifiers";
import { formatMoney, formatConvertedMoney, convertedLabel, initials } from "@/lib/utils";
import { convertedTotal } from "@/lib/currency";
import { OPEN_OPPORTUNITY_STAGES, OPPORTUNITY_STAGE_BAR_LABELS } from "@/lib/rules";
import { OPPORTUNITY_STAGE_PROBABILITY } from "@/lib/labels";
import { BoardColumn } from "@/components/ui/board-column";
import { BoardCard } from "@/components/ui/board-card";
import { changeOpportunityStageAction } from "./actions";

export type BoardOpportunity = {
  id: string;
  /** "Role at Company" (role) or "Company" (company) — the same title the record header and the Convert dialog use. Not shown directly on the card (see organizationName/roleTitles below). */
  name: string;
  stage: string;
  kind: "COMPANY" | "ROLE";
  organizationName: string;
  potentialRoleTitle: string | null;
  /** Company opportunity's own roles, in position order; empty for a role opportunity (which uses potentialRoleTitle instead). */
  roleTitles: string[];
  estimatedFeeAmount: string | null;
  estimatedFeeCurrency: string | null;
  /** value × probability, pre-computed server-side (lib/rules.ts weightedOpportunityValue). */
  weightedValue: number;
  contactName: string | null;
  contactRole: string | null;
  ownerName: string;
};

/** Round 11 Pack C (C1): the role line under the company name — the role title for a role opportunity, "N roles" for 2+ on a company opportunity, the single role title for exactly 1, nothing for 0. */
function roleLine(opp: BoardOpportunity): string | null {
  if (opp.kind === "ROLE") return opp.potentialRoleTitle;
  if (opp.roleTitles.length === 0) return null;
  if (opp.roleTitles.length === 1) return opp.roleTitles[0]!;
  return `${opp.roleTitles.length} roles`;
}

/**
 * Round 11 Pack C (C1): full rebuild to the new card -- company name first,
 * then the role line, then the contact, then a divider with the fee on the
 * left and the owner's initials on the right. No ⋯ menu and no dot; the
 * whole card opens the opportunity, and every line wraps in full instead of
 * clipping (BoardCard's minHeightPx is a minimum, not a fixed height).
 */
function Card({ opp }: { opp: BoardOpportunity }) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: opp.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20 } : undefined;
  const [first, ...restName] = opp.ownerName.split(" ");
  const ownerInitials = initials(first ?? "", restName.join(" "));
  const role = roleLine(opp);

  function handleClick() {
    if (isDragging) return;
    router.push(`/opportunities/${opp.id}`);
  }

  return (
    <BoardCard
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={handleClick}
      isDragging={isDragging}
      draggingClassName="shadow-[0_10px_28px_rgba(0,0,0,0.18)]"
      minHeightPx={168}
      paddingClassName="p-3.5 pb-3"
      roundedClassName="rounded-[8px]"
      footer={
        <>
          <span>{opp.estimatedFeeAmount ? formatMoney(opp.estimatedFeeAmount, opp.estimatedFeeCurrency) : null}</span>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-chip)] text-[10px] font-semibold text-[var(--color-ink2)]">
            {ownerInitials}
          </span>
        </>
      }
      footerClassName="text-[13px] text-[var(--color-ink2)]"
    >
      <span className="text-[13.5px] font-medium leading-tight">{opp.organizationName}</span>
      {role ? <span className="text-[12.5px] leading-tight text-[var(--color-ink2)]">{role}</span> : null}
      {opp.contactName ? <span className="text-[12.5px] leading-tight text-[var(--color-muted)]">{opp.contactName}</span> : null}
    </BoardCard>
  );
}

export function OpportunityBoard({
  initialOpportunities,
  displayCurrency,
  ratesToGbp,
}: {
  initialOpportunities: BoardOpportunity[];
  displayCurrency: string;
  ratesToGbp: Record<string, number>;
}) {
  const [items, setItems] = useState(initialOpportunities);
  const [error, setError] = useState<string | null>(null);
  // Round 6 Q4: the same activationConstraint pattern as the Mandates candidate
  // board (candidate-board.tsx) — a few pixels of pointer movement are needed
  // before dnd-kit treats this as a drag, so a plain click still opens the card.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const columns = useMemo(() => {
    const grouped: Record<string, BoardOpportunity[]> = Object.fromEntries(OPEN_OPPORTUNITY_STAGES.map((s) => [s, []]));
    for (const item of items) grouped[item.stage]?.push(item);
    return grouped;
  }, [items]);

  function applyMove(id: string, toStage: string) {
    // Round 9 bug 2: weightedValue is pre-computed server-side from the fee and
    // the stage's probability, so moving a card client-side has to recompute it
    // for the new stage too -- otherwise it keeps contributing its old stage's
    // weighting to the destination column's total (and its own, once moved on
    // again), which is what let "Contact identified" show a stale total.
    setItems((prev) =>
      prev.map((i) =>
        i.id === id
          ? { ...i, stage: toStage, weightedValue: (Number(i.estimatedFeeAmount ?? 0) * (OPPORTUNITY_STAGE_PROBABILITY[toStage] ?? 0)) / 100 }
          : i,
      ),
    );
    changeOpportunityStageAction({ opportunityId: id, toStage }).catch((e) => {
      setError(e instanceof Error ? e.message : "Failed to move opportunity.");
      setItems(initialOpportunities);
    });
  }

  // Round 6 Q3 (R6 screen 05): the board is stage columns only now — there's no
  // more Won (or Lost/On hold) drop target, so every drag lands on one of the
  // six open stages and just moves the opportunity there.
  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const id = String(active.id);
    const toStage = String(over.id);
    const current = items.find((i) => i.id === id);
    if (!current || current.stage === toStage) return;
    applyMove(id, toStage);
  }

  return (
    <div className="flex flex-1 flex-col">
      {error ? <p className="mb-3 text-sm text-[var(--color-warn)]">{error}</p> : null}
      {/*
        Round 9 bug 14: restrictToFirstScrollableAncestor clamps the dragged
        card's translate to the board's own overflow-x-auto grid (its
        nearest scrollable ancestor) -- it can no longer be dragged past the
        board's own edges or off-screen; dnd-kit's own autoScroll (default
        on) then scrolls that same container as the pointer nears its edge.
      */}
      <DndContext id="opportunity-board" sensors={sensors} onDragEnd={handleDragEnd} modifiers={[restrictToFirstScrollableAncestor]}>
        {/*
          R7 01: Tailwind's `xl` breakpoint is 1280px — at that width and up,
          the six columns are plain equal fractions (grid-cols-6) so they
          always fit the row, however narrow that makes each one. Below
          1280px, each column has a 170px floor (minmax(170px, 1fr)) instead,
          so the row's own minimum width can exceed the viewport and
          overflow-x-auto takes over rather than squashing columns thinner
          than that.
        */}
        <div className="grid flex-1 grid-cols-[repeat(6,minmax(170px,1fr))] items-start gap-2 overflow-x-auto xl:grid-cols-6">
          {OPEN_OPPORTUNITY_STAGES.map((stage) => {
            const stageItems = columns[stage] ?? [];
            // Round 6 Q2: totals convert into the workspace's own default currency —
            // the same displayCurrency the cards' own fees already read in, so a
            // column full of GBP cards never shows a EUR total above them.
            const { amount: weighted, approx } = convertedTotal(
              stageItems.map((o) => ({ amount: o.weightedValue, currency: o.estimatedFeeCurrency })),
              displayCurrency,
              ratesToGbp,
            );
            return <ColumnShell key={stage} stage={stage} items={stageItems} weighted={weighted} approx={approx} displayCurrency={displayCurrency} />;
          })}
        </div>
      </DndContext>
    </div>
  );
}

function ColumnShell({
  stage,
  items,
  weighted,
  approx,
  displayCurrency,
}: {
  stage: (typeof OPEN_OPPORTUNITY_STAGES)[number];
  items: BoardOpportunity[];
  weighted: number;
  approx: boolean;
  displayCurrency: string;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const probability = OPPORTUNITY_STAGE_PROBABILITY[stage] ?? 0;

  return (
    <BoardColumn
      columnRef={setNodeRef}
      isOver={isOver}
      header={
        <>
          <span className="truncate text-[13.5px] font-medium">{OPPORTUNITY_STAGE_BAR_LABELS[stage as keyof typeof OPPORTUNITY_STAGE_BAR_LABELS]}</span>
          <div className="flex items-baseline justify-between gap-2 text-[12px] text-[var(--color-muted)]">
            <span>{probability}% likely</span>
            <span title={convertedLabel("Likely fees", approx, displayCurrency)}>{formatConvertedMoney(weighted, approx, displayCurrency)}</span>
          </div>
        </>
      }
    >
      {items.map((o) => (
        <Card key={o.id} opp={o} />
      ))}
    </BoardColumn>
  );
}
