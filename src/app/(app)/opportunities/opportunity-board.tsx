"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MoreHorizontal, Pencil } from "lucide-react";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToFirstScrollableAncestor } from "@dnd-kit/modifiers";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { formatMoney, formatConvertedMoney, convertedLabel } from "@/lib/utils";
import { convertedTotal } from "@/lib/currency";
import { OPEN_OPPORTUNITY_STAGES, OPPORTUNITY_STAGE_SHORT_LABEL, OPPORTUNITY_STAGE_BAR_LABELS } from "@/lib/rules";
import { OPPORTUNITY_STAGE_PROBABILITY } from "@/lib/labels";
import { NextActionDot } from "@/components/ui/next-action-dot";
import { BoardColumn } from "@/components/ui/board-column";
import { BoardCard } from "@/components/ui/board-card";
import type { NextActionStatus } from "@/lib/next-action-status";
import { changeOpportunityStageAction } from "./actions";
import { LostReasonDialog, type LostReasonResult } from "./lost-reason-dialog";
import { CreateMandateDialog } from "./create-mandate-dialog";

export type BoardOpportunity = {
  id: string;
  /** Already "Company · Role" (round 6 Q1/Q2) — the same title the card, the record header and the Convert dialog all show. */
  name: string;
  stage: string;
  organizationName: string;
  potentialRoleTitle: string | null;
  estimatedFeeAmount: string | null;
  estimatedFeeCurrency: string | null;
  /** value × probability, pre-computed server-side (lib/rules.ts weightedOpportunityValue). */
  weightedValue: number;
  contactName: string | null;
  contactRole: string | null;
  nextActionStatus: NextActionStatus;
};

/** Round 6 Q4 (R6 screen 05): ⋯ menu on every card — Move to, Convert to mandate, Mark lost, Edit — so none of the three depends on a successful drag. */
function CardMenu({
  opp,
  onMove,
  onConvert,
  onMarkLost,
}: {
  opp: BoardOpportunity;
  onMove: (toStage: string) => void;
  onConvert: () => void;
  onMarkLost: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Opportunity actions"
          onClick={(e) => e.stopPropagation()}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--color-muted)] hover:bg-[var(--color-active)]"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      {/*
        React replays a portaled element's events along the React tree, not the
        DOM tree -- so without this, selecting any item here (Convert to mandate
        above all, since it opens a dialog the stray click then lands behind)
        also bubbles up to the card's own onClick and navigates to the record.
      */}
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {OPEN_OPPORTUNITY_STAGES.filter((s) => s !== opp.stage).map((s) => (
              <DropdownMenuItem key={s} onSelect={() => onMove(s)}>
                {OPPORTUNITY_STAGE_SHORT_LABEL[s]}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={onConvert}>Convert to mandate</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={onMarkLost} className="text-[var(--color-warn)]">
          Mark lost
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/opportunities/${opp.id}/edit`}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/**
 * R7 01: the role title and the company are two separate clamped lines
 * again (not the combined "Company · Role" opp.name string, which is kept
 * for the record page title, the Convert dialog, etc. — see BoardOpportunity
 * above), then the contact, then a footer row pinned to the card's bottom
 * with the fee on the left and the next-action dot on the right. Fixed
 * height, whatever the content, per the shared "every card is 128px" rule.
 */
function Card({ opp, onMove, onConvert, onMarkLost }: { opp: BoardOpportunity; onMove: (toStage: string) => void; onConvert: () => void; onMarkLost: () => void }) {
  const router = useRouter();
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: opp.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20 } : undefined;

  function handleClick() {
    if (isDragging) return;
    router.push(`/opportunities/${opp.id}`);
  }

  return (
    // Round 6 Q4: select-none (part of the shared BoardCard shell) keeps a
    // short, accidental mouse drag from highlighting the card's text instead
    // of picking the card up — the activationConstraint distance below stops
    // it registering as a drag at all, but without this the browser's own
    // text selection can still kick in first and make a real drag feel like
    // it "didn't work".
    <BoardCard
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={handleClick}
      isDragging={isDragging}
      draggingClassName="shadow-[0_10px_28px_rgba(0,0,0,0.18)]"
      footer={
        <>
          <span className="truncate">{formatMoney(opp.estimatedFeeAmount, opp.estimatedFeeCurrency)}</span>
          <NextActionDot status={opp.nextActionStatus} />
        </>
      }
      footerClassName="text-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[14.5px] font-medium leading-tight">{opp.potentialRoleTitle ?? opp.name}</span>
        <CardMenu opp={opp} onMove={onMove} onConvert={onConvert} onMarkLost={onMarkLost} />
      </div>
      <span className="truncate text-[13px] leading-tight text-[var(--color-muted)]">{opp.organizationName}</span>
      {opp.contactName ? <span className="truncate text-[13px] leading-tight text-[var(--color-muted)]">{opp.contactName}</span> : null}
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
  const router = useRouter();
  const [items, setItems] = useState(initialOpportunities);
  const [pendingLost, setPendingLost] = useState<string | null>(null);
  const [pendingConvert, setPendingConvert] = useState<string | null>(null);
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

  function applyMove(id: string, toStage: string, extra?: Record<string, unknown>) {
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
    changeOpportunityStageAction({ opportunityId: id, toStage, ...extra }).catch((e) => {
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

  const pendingLostOpp = items.find((i) => i.id === pendingLost);
  const pendingConvertOpp = items.find((i) => i.id === pendingConvert);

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
        <div
          className="grid flex-1 grid-cols-[repeat(6,minmax(170px,1fr))] items-stretch gap-2 overflow-x-auto xl:grid-cols-6"
          style={{ minHeight: 420 }}
        >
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
            return (
              <ColumnShell
                key={stage}
                stage={stage}
                items={stageItems}
                weighted={weighted}
                approx={approx}
                displayCurrency={displayCurrency}
                onMove={(id, toStage) => applyMove(id, toStage)}
                onConvert={setPendingConvert}
                onMarkLost={setPendingLost}
              />
            );
          })}
        </div>
      </DndContext>

      <LostReasonDialog
        open={pendingLostOpp !== undefined}
        context={pendingLostOpp ? `${pendingLostOpp.name} · ${formatMoney(pendingLostOpp.estimatedFeeAmount, pendingLostOpp.estimatedFeeCurrency)}` : undefined}
        onCancel={() => setPendingLost(null)}
        onConfirm={(result: LostReasonResult) => {
          if (pendingLost) applyMove(pendingLost, "LOST", result);
          setPendingLost(null);
        }}
      />
      <CreateMandateDialog
        open={pendingConvert !== null}
        opportunityId={pendingConvert}
        context={pendingConvertOpp?.name}
        onClose={() => {
          setPendingConvert(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function ColumnShell({
  stage,
  items,
  weighted,
  approx,
  displayCurrency,
  onMove,
  onConvert,
  onMarkLost,
}: {
  stage: (typeof OPEN_OPPORTUNITY_STAGES)[number];
  items: BoardOpportunity[];
  weighted: number;
  approx: boolean;
  displayCurrency: string;
  onMove: (id: string, toStage: string) => void;
  onConvert: (id: string) => void;
  onMarkLost: (id: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  const probability = OPPORTUNITY_STAGE_PROBABILITY[stage] ?? 0;

  return (
    <BoardColumn
      columnRef={setNodeRef}
      isOver={isOver}
      header={
        <>
          <span className="truncate text-[14px] font-medium">{OPPORTUNITY_STAGE_BAR_LABELS[stage as keyof typeof OPPORTUNITY_STAGE_BAR_LABELS]}</span>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[13px] text-[var(--color-muted)]">{probability}% likely</span>
            <span title={convertedLabel("Likely fees", approx, displayCurrency)} className="text-[13px] text-[var(--color-muted)]">
              {formatConvertedMoney(weighted, approx, displayCurrency)}
            </span>
          </div>
          <span className="h-1 w-full overflow-hidden rounded-full bg-[var(--color-track)]">
            <span className="block h-full rounded-full bg-[var(--color-navy)]" style={{ width: `${probability}%` }} />
          </span>
        </>
      }
    >
      {items.map((o) => (
        <Card key={o.id} opp={o} onMove={(toStage) => onMove(o.id, toStage)} onConvert={() => onConvert(o.id)} onMarkLost={() => onMarkLost(o.id)} />
      ))}
    </BoardColumn>
  );
}
