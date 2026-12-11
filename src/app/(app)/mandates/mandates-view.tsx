"use client";

import { useState } from "react";
import { LayoutGrid, List as ListIcon } from "lucide-react";
import { LinkSegmentedToggle } from "@/components/ui/segmented-toggle";
import { DeskPicker, type DeskOption } from "@/components/shell/desk-picker";
import { cn } from "@/lib/utils";
import { MandateBoard, type BoardMandate } from "./mandate-board";
import { LiveMandatesList, ClosedMandatesList, type LiveMandateListRow, type ClosedMandateListRow } from "./mandates-list";

/** Round 11 Pack C (C10): Live/Closed segmented toggle, the same shape as Board/List but local state, not a link -- only shown in List view, beside it. */
function LiveClosedToggle({ value, onChange, liveCount, closedCount }: { value: "live" | "closed"; onChange: (v: "live" | "closed") => void; liveCount: number; closedCount: number }) {
  return (
    <div role="radiogroup" aria-label="Live or closed" className="inline-flex overflow-hidden rounded-md border border-[var(--color-line)]">
      {(["live", "closed"] as const).map((v) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "flex h-9 items-center gap-1.5 px-[14px] text-[13px] font-medium transition-colors",
            value === v ? "bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "bg-[var(--color-card)] text-[var(--color-ink)] hover:bg-[var(--color-active)]",
          )}
        >
          {v === "live" ? "Live" : "Closed"} <span className={value === v ? "text-[var(--color-navy-ink)] opacity-70" : "text-[var(--color-muted)]"}>{v === "live" ? liveCount : closedCount}</span>
        </button>
      ))}
    </div>
  );
}

export function MandatesView({
  display,
  liveMandates,
  liveListRows,
  closedListRows,
  deskOptions,
  deskValue,
  displayCurrency,
  ratesToGbp,
}: {
  display: "board" | "list";
  liveMandates: BoardMandate[];
  liveListRows: LiveMandateListRow[];
  closedListRows: ClosedMandateListRow[];
  deskOptions: DeskOption[];
  deskValue: string;
  displayCurrency: string;
  ratesToGbp: Record<string, number>;
}) {
  const [liveClosed, setLiveClosed] = useState<"live" | "closed">("live");

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div data-toolbar className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <LinkSegmentedToggle
            name="Board or list"
            value={display}
            options={[
              { value: "board", label: "Board", icon: LayoutGrid, href: "?display=board" },
              { value: "list", label: "List", icon: ListIcon, href: "?display=list" },
            ]}
          />
          {display === "list" ? <LiveClosedToggle value={liveClosed} onChange={setLiveClosed} liveCount={liveListRows.length} closedCount={closedListRows.length} /> : null}
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5">
          <DeskPicker options={deskOptions} initialValue={deskValue} />
        </div>
      </div>

      {display === "board" ? (
        <MandateBoard mandates={liveMandates} displayCurrency={displayCurrency} ratesToGbp={ratesToGbp} />
      ) : liveClosed === "live" ? (
        <LiveMandatesList rows={liveListRows} />
      ) : (
        <ClosedMandatesList rows={closedListRows} />
      )}
    </div>
  );
}
