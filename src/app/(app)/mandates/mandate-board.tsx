"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NextActionDot } from "@/components/ui/next-action-dot";
import { BoardColumn } from "@/components/ui/board-column";
import { BoardCard } from "@/components/ui/board-card";
import type { NextActionStatus } from "@/lib/next-action-status";
import { MANDATE_LIVE_BOARD_COLUMNS, type MandateLiveBoardColumn } from "@/lib/rules";

export type BoardMandate = {
  id: string;
  reference: string;
  title: string;
  column: MandateLiveBoardColumn;
  organizationName: string;
  cardLine: string;
  nextActionStatus: NextActionStatus;
};

/**
 * R7 02: the screenshot shows a ⋯ icon on every mandate card, but the
 * generic "Move to / Convert to mandate / Mark lost / Edit" menu from the
 * other two boards doesn't apply to a mandate — its board column is derived
 * from its furthest candidate (see mandateBoardColumn in lib/rules.ts), not
 * set by hand, and "Convert to mandate" / "Not progressed" are candidate
 * and opportunity actions, not mandate ones. So this menu just has Edit,
 * the one action that genuinely belongs on the mandate record itself.
 */
function CardMenu({ mandateId }: { mandateId: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Mandate actions"
          onClick={(e) => e.stopPropagation()}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--color-muted)] hover:bg-[var(--color-active)]"
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      {/* Stops a portaled item's click bubbling, via the React tree, to the card's own onClick (see opportunity-board.tsx CardMenu for the full explanation). */}
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem asChild>
          <Link href={`/mandates/${mandateId}/edit`}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Card({ m }: { m: BoardMandate }) {
  const router = useRouter();

  return (
    <BoardCard
      onClick={() => router.push(`/mandates/${m.id}`)}
      footer={
        <>
          <span className="truncate">{m.cardLine}</span>
          <NextActionDot status={m.nextActionStatus} />
        </>
      }
      footerClassName="text-[13.5px] text-[var(--color-ink2)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[14.5px] font-medium leading-tight">{m.title}</span>
        <CardMenu mandateId={m.id} />
      </div>
      <span className="truncate text-[13px] leading-tight text-[var(--color-muted)]">{m.organizationName}</span>
    </BoardCard>
  );
}

function Column({ column, items }: { column: MandateLiveBoardColumn; items: BoardMandate[] }) {
  return (
    <BoardColumn className="flex-1" header={<span className="text-[14px] font-medium">{column}</span>}>
      {items.map((m) => (
        <Card key={m.id} m={m} />
      ))}
    </BoardColumn>
  );
}

/** Round 5 screen 13: a mandate's column is worked out from its furthest candidate (candidate-process-actions.ts keeps the stored status in step), so there's nothing to drag here — Brief is the only one set by having no candidates yet. */
export function MandateBoard({ mandates }: { mandates: BoardMandate[] }) {
  const columns = useMemo(() => {
    const grouped: Record<MandateLiveBoardColumn, BoardMandate[]> = Object.fromEntries(MANDATE_LIVE_BOARD_COLUMNS.map((c) => [c, []])) as unknown as Record<
      MandateLiveBoardColumn,
      BoardMandate[]
    >;
    for (const m of mandates) grouped[m.column]!.push(m);
    return grouped;
  }, [mandates]);

  return (
    <div className="flex flex-1 gap-2 overflow-x-auto" style={{ minHeight: 420 }}>
      {MANDATE_LIVE_BOARD_COLUMNS.map((c) => (
        <Column key={c} column={c} items={columns[c]} />
      ))}
    </div>
  );
}
