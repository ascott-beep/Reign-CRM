"use client";

import { cn } from "@/lib/utils";

/**
 * Round 2 section 3 — shared stage progress bar for the opportunity and
 * mandate record headers: current stage plus days spent in each one.
 * Visual language matches the existing mandates/stage-bar.tsx (done/
 * current/future segments); this version also takes a day count per step.
 *
 * Round 3 item 8: pass `onStepClick` to make every step but the current one
 * and the last (Won/Filled — those go through their own dedicated button)
 * clickable, replacing the old separate stage dropdown.
 */
export function StageProgressBar({
  steps,
  currentIndex,
  days,
  stepCountLabel,
  onStepClick,
  finalStepDateLabel,
  showDayCount = true,
}: {
  steps: { key: string; label: string }[];
  currentIndex: number;
  days: Partial<Record<string, number>>;
  stepCountLabel?: string;
  onStepClick?: (key: string, index: number) => void;
  /** Round 4 screen 09 (R4OppWon): once a process is complete, the last step shows the date it was reached ("27 Nov") instead of a day count. */
  finalStepDateLabel?: string;
  /** Round 6 Q5 (R6 screen 04): the opportunity record's bar drops the day-count
   * caption under every step entirely, including the current one — just the
   * stages and the fill. The Mandates bar isn't part of this round's redesign,
   * so it keeps showing day counts by not passing this prop. */
  showDayCount?: boolean;
}) {
  return (
    <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((s, i) => {
        const done = i < currentIndex;
        const current = i === currentIndex;
        const isFinal = i === steps.length - 1;
        const d = showDayCount ? days[s.key] : undefined;
        const clickable = Boolean(onStepClick) && !current && !isFinal;
        // Round 6 Q5 (R6 screen 04): no "not started" caption under an unreached
        // step — the bar's own fill/outline already says that, plainly.
        const dayText =
          isFinal && finalStepDateLabel
            ? `, ${finalStepDateLabel}`
            : d === undefined
              ? ""
              : current
                ? `, ${d} days so far`
                : `, ${d} days`;
        const stepAriaLabel = `${done ? "Done" : current ? "Current stage" : "Upcoming"}: ${s.label}${dayText}`;
        const stepText = isFinal && finalStepDateLabel ? finalStepDateLabel : d === undefined ? "" : current ? `${d}d so far` : `${d}d`;
        const content = (
          <>
            <span className={cn("h-1.5 rounded-full", done ? "bg-[var(--color-dot)]" : current ? "bg-[var(--color-bar)]" : "bg-[var(--color-track)]")} />
            <span className={cn("truncate text-[13.5px]", current ? "font-medium text-[var(--color-ink)]" : done ? "text-[var(--color-ink2)]" : "text-[var(--color-muted)]")}>
              {s.label}
            </span>
            <span className="truncate text-xs text-[var(--color-muted)]">{stepText}</span>
          </>
        );
        return (
          <li key={s.key} className="flex min-w-0 flex-col gap-2.5" aria-current={current ? "step" : undefined}>
            {clickable ? (
              <button type="button" onClick={() => onStepClick!(s.key, i)} aria-label={`Move to ${s.label}`} className="flex min-w-0 flex-col gap-2.5 text-left hover:opacity-70">
                {content}
              </button>
            ) : (
              <span aria-label={stepAriaLabel} className="flex min-w-0 flex-col gap-2.5">
                {content}
              </span>
            )}
          </li>
        );
      })}
      {stepCountLabel ? <li className="sr-only">{stepCountLabel}</li> : null}
    </ol>
  );
}
