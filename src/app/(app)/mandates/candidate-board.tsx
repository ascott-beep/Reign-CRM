"use client";

import { useMemo, useState } from "react";
import { MoreHorizontal, ChevronDown, ChevronRight } from "lucide-react";
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { NextActionDot } from "@/components/ui/next-action-dot";
import { CANDIDATE_BOARD_COLUMNS, candidateBoardColumn, candidatePlainStatus, type CandidateBoardColumn } from "@/lib/rules";
import { cn } from "@/lib/utils";
import type { NextActionStatus } from "@/lib/next-action-status";
import { changeProcessStageAction } from "./candidate-process-actions";
import { ProcessStageDialog, type ProcessStageDialogResult } from "./process-stage-dialog";
import { ProcessDetailDialog } from "./process-detail-dialog";
import type { CandidateProcessStage } from "@prisma/client";

export type BoardCandidate = {
  id: string;
  candidateFirstName: string;
  candidateName: string;
  candidateTitle: string | null;
  candidateCompany: string | null;
  stage: CandidateProcessStage;
  nextStepText: string | null;
  nextActionStatus: NextActionStatus;
};

/** The raw stage used when a candidate is dropped into (or moved to) a column that groups several stored stages. */
const CANONICAL_STAGE_FOR_COLUMN: Record<CandidateBoardColumn, CandidateProcessStage> = {
  Longlist: "LONGLISTED",
  Approached: "CONTACTED",
  Interested: "INTERESTED",
  Shortlist: "SUBMITTED",
  "Client interviews": "FIRST_INTERVIEW",
  Offer: "OFFER",
  Placed: "PLACED",
};

/**
 * R7 03: no avatar circle (dropped), the name wraps to 2 lines before an
 * ellipsis instead of cutting at 1 (long names like "Katarzyna Wysocki" were
 * being cut), then role · company, a thin divider, then the footer row
 * pinned to the bottom with the next step on the left and the dot on the
 * right. Fixed 128px height whatever the content, like the other boards.
 * Clicking the card body opens the detail dialog; the ⋯ button has its own
 * stopPropagation so it still opens its menu instead.
 */
function Card({ c, onOpenDetail }: { c: BoardCandidate; onOpenDetail: (id: string) => void }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: c.id });
  const style = transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, zIndex: 20, boxShadow: "var(--shadow-overlay)" } : undefined;

  function handleClick() {
    if (isDragging) return;
    onOpenDetail(c.id);
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      onClick={handleClick}
      className={cn(
        "box-border flex h-[128px] w-full cursor-default select-none flex-col gap-1 overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-2.5 text-[var(--color-ink)]",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[13.5px] font-medium leading-tight">{c.candidateName}</span>
        <CardMenu candidate={c} />
      </div>
      <span className="truncate text-xs text-[var(--color-muted)]">{[c.candidateTitle, c.candidateCompany].filter(Boolean).join(" · ")}</span>
      <span className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2 text-xs text-[var(--color-ink2)]">
        <span className="truncate">{c.nextStepText ?? "No next step"}</span>
        <NextActionDot status={c.nextActionStatus} />
      </span>
    </div>
  );
}

function CardMenu({ candidate }: { candidate: BoardCandidate }) {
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
        <DropdownMenuContent align="end">
          {CANDIDATE_BOARD_COLUMNS.filter((col) => col !== currentColumn && col !== "Placed").map((col) => (
            <DropdownMenuItem key={col} onSelect={() => changeProcessStageAction({ candidateProcessId: candidate.id, toStage: CANONICAL_STAGE_FOR_COLUMN[col] })}>
              Move to {col}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setExitOpen(true)} className="text-[var(--color-warn)]">
            Not progressed
          </DropdownMenuItem>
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
 * R7 03: no panel/background/border around the column any more (unlike the
 * Opportunities and Mandates boards, which keep theirs) — the header and
 * cards sit directly on the page. A column still gets a dashed drop
 * outline while something is dragged over it, so drag and drop stays
 * legible without a permanent box. min-h keeps every column running down
 * to the bottom of the screen instead of stopping short of it.
 */
function Column({ column, items, onOpenDetail }: { column: CandidateBoardColumn; items: BoardCandidate[]; onOpenDetail: (id: string) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: column });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex min-h-[calc(100vh-320px)] min-w-0 flex-1 flex-col gap-2 rounded-[6px] border border-transparent p-1",
        isOver && "border-dashed border-[var(--color-navy)]",
      )}
    >
      <div className="flex flex-col px-1.5 pb-1.5 pt-0.5">
        <span className="text-[13.5px] font-medium">{column}</span>
        {items.length > 0 ? <span className="text-xs text-[var(--color-muted)]">{items.length}</span> : null}
      </div>
      {items.map((c) => (
        <Card key={c.id} c={c} onOpenDetail={onOpenDetail} />
      ))}
    </div>
  );
}

export function CandidateBoard({ candidates }: { candidates: BoardCandidate[] }) {
  const [items, setItems] = useState(candidates);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [hiddenOpen, setHiddenOpen] = useState(false);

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
    if (!current || candidateBoardColumn(current.stage) === toColumn || toColumn === "Placed") return;
    const toStage = CANONICAL_STAGE_FOR_COLUMN[toColumn];
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, stage: toStage } : i)));
    changeProcessStageAction({ candidateProcessId: id, toStage }).catch(() => setItems(candidates));
  }

  return (
    <div className="flex flex-col gap-3">
      <DndContext id="candidate-board" sensors={sensors} onDragEnd={handleDragEnd}>
        {/* R7 03: full page width, all seven columns sharing it equally, no sideways scroll. */}
        <div className="flex w-full gap-3 pb-1">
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
    </div>
  );
}
