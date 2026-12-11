"use client";

import { useMemo, useState } from "react";
import { MoreHorizontal, ChevronDown, ChevronRight } from "lucide-react";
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
import { BoardColumn } from "@/components/ui/board-column";
import { BoardCard } from "@/components/ui/board-card";
import { CANDIDATE_BOARD_COLUMNS, candidateBoardColumn, candidatePlainStatus, type CandidateBoardColumn } from "@/lib/rules";
import { cn } from "@/lib/utils";
import { changeProcessStageAction } from "./candidate-process-actions";
import { ProcessStageDialog, type ProcessStageDialogResult } from "./process-stage-dialog";
import { ProcessDetailDialog } from "./process-detail-dialog";
import { PlaceCandidateDialog } from "./place-candidate-dialog";
import type { CandidateProcessStage } from "@prisma/client";

export type BoardCandidate = {
  id: string;
  candidateFirstName: string;
  candidateName: string;
  candidateTitle: string | null;
  candidateCompany: string | null;
  stage: CandidateProcessStage;
  nextStepText: string | null;
};

/** The raw stage used when a candidate is dropped into (or moved to) a column that groups several stored stages. */
const CANONICAL_STAGE_FOR_COLUMN: Record<CandidateBoardColumn, CandidateProcessStage> = {
  Longlist: "LONGLISTED",
  Approached: "CONTACTED",
  Interested: "INTERESTED",
  Shortlist: "SUBMITTED",
  Interviews: "FIRST_INTERVIEW",
  Offer: "OFFER",
  Placed: "PLACED",
};

/**
 * R7 03: no avatar circle (dropped), the name wraps to 2 lines before an
 * ellipsis instead of cutting at 1 (long names like "Katarzyna Wysocki" were
 * being cut), then role · company, a thin divider, then the footer row
 * pinned to the bottom with the next step on the left and the dot on the
 * right. Clicking the card body opens the detail dialog; the ⋯ button has
 * its own stopPropagation so it still opens its menu instead.
 *
 * R8 Part A: the fixed-128px shell, border/background/radius and the
 * footer-pinned-to-the-bottom mechanics now live in the shared `BoardCard`
 * (used by the Opportunities and Mandates boards too) instead of being
 * hand-rolled here a third time.
 */
function Card({ c, onOpenDetail }: { c: BoardCandidate; onOpenDetail: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20, boxShadow: "var(--shadow-overlay)" } : undefined;

  function handleClick() {
    if (isDragging) return;
    onOpenDetail(c.id);
  }

  return (
    <BoardCard
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={handleClick}
      isDragging={isDragging}
      draggingClassName="opacity-40"
      footer={<span className="truncate">{c.nextStepText ?? "No next step"}</span>}
      footerClassName="text-xs text-[var(--color-ink2)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[13.5px] font-medium leading-tight">{c.candidateName}</span>
        <CardMenu candidate={c} onOpenDetail={onOpenDetail} />
      </div>
      <span className="truncate text-xs text-[var(--color-muted)]">{[c.candidateTitle, c.candidateCompany].filter(Boolean).join(" · ")}</span>
    </BoardCard>
  );
}

function CardMenu({ candidate, onOpenDetail }: { candidate: BoardCandidate; onOpenDetail: (id: string) => void }) {
  const [exitOpen, setExitOpen] = useState(false);
  const currentColumn = candidateBoardColumn(candidate.stage);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Candidate actions"
            onClick={(e) => e.stopPropagation()}
            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--color-muted)] hover:bg-[var(--color-active)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        {/* Stops a portaled item's click bubbling, via the React tree, to the card's own onClick (see opportunity-board.tsx CardMenu for the full explanation). */}
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Move to</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {CANDIDATE_BOARD_COLUMNS.filter((col) => col !== currentColumn && col !== "Placed").map((col) => (
                <DropdownMenuItem key={col} onSelect={() => changeProcessStageAction({ candidateProcessId: candidate.id, toStage: CANONICAL_STAGE_FOR_COLUMN[col] })}>
                  {col}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem onSelect={() => setExitOpen(true)} className="text-[var(--color-warn)]">
            Not progressed
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => onOpenDetail(candidate.id)}>Open profile</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ProcessStageDialog
        open={exitOpen}
        candidateFirstName={candidate.candidateFirstName}
        context={candidate.candidateCompany ?? ""}
        onCancel={() => setExitOpen(false)}
        onConfirm={(result: ProcessStageDialogResult) => {
          changeProcessStageAction({ candidateProcessId: candidate.id, ...result });
          setExitOpen(false);
        }}
      />
    </>
  );
}

/**
 * R8 Part A: brought back the sunk panel the Opportunities and Mandates
 * boards already had (Round 7 had deliberately dropped it here, for a
 * different reason — this round's brief asks for it back, with 10px
 * corners rather than the other boards' 6px). min-h keeps every column
 * running down to the bottom of the screen instead of stopping short of it.
 */
function Column({ column, items, onOpenDetail }: { column: CandidateBoardColumn; items: BoardCandidate[]; onOpenDetail: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  return (
    <BoardColumn
      radius="lg"
      isOver={isOver}
      columnRef={setNodeRef}
      className="min-h-[calc(100vh-300px)]"
      header={
        <>
          <span className="text-[13.5px] font-medium">{column}</span>
          {items.length > 0 ? <span className="text-xs text-[var(--color-muted)]">{items.length} candidate{items.length === 1 ? "" : "s"}</span> : null}
        </>
      }
    >
      {items.map((c) => (
        <Card key={c.id} c={c} onOpenDetail={onOpenDetail} />
      ))}
    </BoardColumn>
  );
}

export function CandidateBoard({ candidates }: { candidates: BoardCandidate[] }) {
  const [items, setItems] = useState(candidates);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [placeDialogId, setPlaceDialogId] = useState<string | null>(null);

  // Round 6 Part A item 4 (M1): `items` is only ever seeded from `candidates`
  // on first mount, so a candidate added after this board was first rendered
  // (via the Add candidate dialog's revalidation, which re-renders the
  // parent server component with a fresh `candidates` prop) never reached
  // the board's own state -- it showed up in the server-computed "N
  // candidates" summary but not in any column, until a hard reload. Resync
  // whenever the server gives us a new list, adjusting state during render
  // (React's documented pattern for this) rather than in an effect, so it
  // can't cascade an extra render.
  const [prevCandidates, setPrevCandidates] = useState(candidates);
  if (candidates !== prevCandidates) {
    setPrevCandidates(candidates);
    setItems(candidates);
  }
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  const columns = useMemo(() => {
    const grouped = Object.fromEntries(CANDIDATE_BOARD_COLUMNS.map((c) => [c, [] as BoardCandidate[]])) as unknown as Record<CandidateBoardColumn, BoardCandidate[]>;
    const hidden: BoardCandidate[] = [];
    for (const c of items) {
      const column = candidateBoardColumn(c.stage);
      if (column) grouped[column]!.push(c);
      else hidden.push(c);
    }
    return { grouped, hidden };
  }, [items]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over) return;
    const id = String(active.id);
    const toColumn = over.id as CandidateBoardColumn;
    const current = items.find((i) => i.id === id);
    if (!current || candidateBoardColumn(current.stage) === toColumn) return;
    // C14: dropping onto Placed opens the Place candidate pop-up instead of
    // moving the card straight away -- the move only happens once that form
    // is saved (see the dialog's onDone below).
    if (toColumn === "Placed") {
      setPlaceDialogId(id);
      return;
    }
    const toStage = CANONICAL_STAGE_FOR_COLUMN[toColumn];
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, stage: toStage } : i)));
    changeProcessStageAction({ candidateProcessId: id, toStage }).catch(() => setItems(candidates));
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Round 9 bug 14: see opportunity-board.tsx's DndContext for why this modifier is here. */}
      <DndContext id="candidate-board" sensors={sensors} onDragEnd={handleDragEnd} modifiers={[restrictToFirstScrollableAncestor]}>
        {/*
          R8 Part A: same breakpoint pattern as the Opportunities board
          (opportunity-board.tsx) — Tailwind's `xl` breakpoint is 1280px, so
          at that width and up the seven columns are plain equal fractions
          (grid-cols-7), which always divides the available row without
          overflowing however narrow that makes each one; this is what
          makes all seven fit at 1440px with no sideways scroll. Below
          1280px, each column has a 170px floor (minmax(170px, 1fr))
          instead, so the row's own minimum width can exceed the viewport
          and overflow-x-auto takes over rather than squashing columns
          thinner than that.
        */}
        <div className="grid w-full grid-cols-[repeat(7,minmax(170px,1fr))] items-stretch gap-2 overflow-x-auto pb-1 xl:grid-cols-7">
          {CANDIDATE_BOARD_COLUMNS.map((c) => (
            <Column key={c} column={c} items={columns.grouped[c]} onOpenDetail={setDetailId} />
          ))}
        </div>
      </DndContext>

      {columns.hidden.length > 0 ? (
        <div className="w-full rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
          <button
            type="button"
            onClick={() => setHiddenOpen((v) => !v)}
            className="flex h-10 w-full items-center justify-between px-4 text-[13.5px] text-[var(--color-ink2)]"
          >
            <span>
              {columns.hidden.length} not progressed or withdrawn
            </span>
            {hiddenOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>
          {hiddenOpen ? (
            <div className="flex flex-col">
              {columns.hidden.map((c, i) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setDetailId(c.id)}
                  className={cn("flex items-center justify-between gap-3 px-4 py-2.5 text-left text-[13.5px] text-[var(--color-ink)]", i > 0 && "border-t border-[var(--color-line)]")}
                >
                  <span className="truncate">{c.candidateName}</span>
                  <span className="shrink-0 text-xs text-[var(--color-muted)]">{candidatePlainStatus(c.stage).label}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <ProcessDetailDialog candidateProcessId={detailId} onClose={() => setDetailId(null)} />
      <PlaceCandidateDialog
        open={placeDialogId !== null}
        candidateProcessId={placeDialogId}
        onClose={() => setPlaceDialogId(null)}
        onDone={() => {
          setItems((prev) => prev.map((i) => (i.id === placeDialogId ? { ...i, stage: "PLACED" } : i)));
          setPlaceDialogId(null);
        }}
      />
    </div>
  );
}
