"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { formatMoney, formatConvertedMoney, convertedLabel, initials } from "@/lib/utils";
import { convertedTotal } from "@/lib/currency";
import { BoardColumn } from "@/components/ui/board-column";
import { BoardCard } from "@/components/ui/board-card";
import { MANDATE_LIVE_BOARD_COLUMNS, type MandateLiveBoardColumn } from "@/lib/rules";

export type BoardMandate = {
  id: string;
  reference: string;
  title: string;
  column: MandateLiveBoardColumn;
  organizationName: string;
  cardLine: string;
  feeAmount: number | null;
  feeCurrency: string | null;
  ownerName: string;
};

/**
 * Round 11 Pack C (C10): full rebuild to the new card -- same shell as the
 * Opportunities board (C1): role, client, candidate count, a divider with
 * the fee on the left and the owner's initials on the right. No ⋯ menu and
 * no dot (Edit lives on the mandate record itself); clicking anywhere opens
 * the mandate. Nothing here is draggable -- a mandate's column is worked
 * out from its furthest candidate, not set by hand.
 */
function Card({ m }: { m: BoardMandate }) {
  const router = useRouter();
  const [first, ...restName] = m.ownerName.split(" ");
  const ownerInitials = initials(first ?? "", restName.join(" "));

  return (
    <BoardCard
      onClick={() => router.push(`/mandates/${m.id}`)}
      minHeightPx={184}
      paddingClassName="p-3.5 pb-3"
      roundedClassName="rounded-[8px]"
      footer={
        <>
          <span>{m.feeAmount ? formatMoney(m.feeAmount, m.feeCurrency ?? "GBP") : null}</span>
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-chip)] text-[10px] font-semibold text-[var(--color-ink2)]">{ownerInitials}</span>
        </>
      }
      footerClassName="text-[13px] text-[var(--color-ink2)]"
    >
      <span className="text-[13.5px] font-medium leading-tight">{m.title}</span>
      <span className="text-[12.5px] leading-tight text-[var(--color-ink2)]">{m.organizationName}</span>
      <span className="text-[12.5px] leading-tight text-[var(--color-muted)]">{m.cardLine}</span>
    </BoardCard>
  );
}

function ColumnShell({
  column,
  items,
  feeTotal,
  approx,
  displayCurrency,
}: {
  column: MandateLiveBoardColumn;
  items: BoardMandate[];
  feeTotal: number;
  approx: boolean;
  displayCurrency: string;
}) {
  return (
    <BoardColumn
      header={
        <>
          <span className="truncate text-[13.5px] font-medium">{column}</span>
          {items.length > 0 ? (
            <div className="flex items-baseline justify-between gap-2 text-[12px] text-[var(--color-muted)]">
              <span>
                {items.length} mandate{items.length === 1 ? "" : "s"}
              </span>
              {feeTotal > 0 ? <span title={convertedLabel("Total fees", approx, displayCurrency)}>{formatConvertedMoney(feeTotal, approx, displayCurrency)}</span> : null}
            </div>
          ) : null}
        </>
      }
    >
      {items.map((m) => (
        <Card key={m.id} m={m} />
      ))}
    </BoardColumn>
  );
}

/** Round 5 screen 13: a mandate's column is worked out from its furthest candidate (candidate-process-actions.ts keeps the stored status in step), so there's nothing to drag here — Brief is the only one set by having no candidates yet. */
export function MandateBoard({ mandates, displayCurrency, ratesToGbp }: { mandates: BoardMandate[]; displayCurrency: string; ratesToGbp: Record<string, number> }) {
  const columns = useMemo(() => {
    const grouped: Record<MandateLiveBoardColumn, BoardMandate[]> = Object.fromEntries(MANDATE_LIVE_BOARD_COLUMNS.map((c) => [c, []])) as unknown as Record<
      MandateLiveBoardColumn,
      BoardMandate[]
    >;
    for (const m of mandates) grouped[m.column]!.push(m);
    return grouped;
  }, [mandates]);

  return (
    <div className="grid flex-1 grid-cols-[repeat(6,minmax(170px,1fr))] items-start gap-2 overflow-x-auto xl:grid-cols-6" style={{ minHeight: 420 }}>
      {MANDATE_LIVE_BOARD_COLUMNS.map((c) => {
        const items = columns[c];
        const { amount: feeTotal, approx } = convertedTotal(
          items.map((m) => ({ amount: m.feeAmount ?? 0, currency: m.feeCurrency })),
          displayCurrency,
          ratesToGbp,
        );
        return <ColumnShell key={c} column={c} items={items} feeTotal={feeTotal} approx={approx} displayCurrency={displayCurrency} />;
      })}
    </div>
  );
}
