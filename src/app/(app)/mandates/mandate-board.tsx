"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { NextActionDot } from "@/components/ui/next-action-dot";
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
      <DropdownMenuContent align="end">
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
    <div
      onClick={() => router.push(`/mandates/${m.id}`)}
      className="box-border flex h-[128px] w-full cursor-default flex-col gap-1 overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-3 text-[var(--color-ink)]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 text-[14.5px] font-medium leading-tight">{m.title}</span>
        <CardMenu mandateId={m.id} />
      </div>
      <span className="truncate text-[13px] leading-tight text-[var(--color-muted)]">{m.organizationName}</span>
      <span className="mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2 text-[13.5px] text-[var(--color-ink2)]">
        <span className="truncate">{m.cardLine}</span>
        <NextActionDot status={m.nextActionStatus} />
      </span>
    </div>
  );
}

function Column({ column, items }: { column: MandateLiveBoardColumn; items: BoardMandate[] }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-sunk)] p-2">
      <div className="px-1.5 pb-1 pt-0.5">
        <span className="text-[14px] font-medium">{column}</span>
      </div>
      {items.map((m) => (
        <Card key={m.id} m={m} />
      ))}
    </div>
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
