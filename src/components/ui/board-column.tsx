import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Round 8 Part A: the sunk-panel column shell shared by the Opportunities,
 * Mandates and Candidates boards. Before this, all three hand-rolled the
 * same "rounded border, sunk background, header slot" markup independently
 * (and the Candidates board had dropped it entirely in Round 7). Pulling it
 * out here means a future visual change to "what a board column looks
 * like" happens once, not three times in three almost-identical strings.
 *
 * `header` is a slot, not a fixed shape, because the three boards show
 * different things there (Mandates: a title only; Opportunities: a title
 * plus a probability/fee line and a progress bar; Candidates: a title plus
 * an optional "N candidates" count) — only the panel around it is shared.
 */
export function BoardColumn({
  radius = "sm",
  isOver,
  columnRef,
  header,
  className,
  children,
}: {
  /** "sm" = 6px corners, the Opportunities/Mandates boards' existing radius. "lg" = 10px, the Candidates board's explicit Round 8 spec. */
  radius?: "sm" | "lg";
  /** Highlights the column while a dragged card is over it. Omit entirely for a column that isn't a drop target (the Mandates board has no drag). */
  isOver?: boolean;
  /** dnd-kit's `setNodeRef` (or any element ref callback), for a column that's a drop target. */
  columnRef?: (element: HTMLElement | null) => void;
  header: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      ref={columnRef}
      className={cn(
        "flex min-w-0 flex-col gap-2 border bg-[var(--color-sunk)] p-2",
        radius === "lg" ? "rounded-[10px]" : "rounded-[6px]",
        isOver ? "border-[var(--color-navy)]" : "border-[var(--color-line)]",
        className,
      )}
    >
      <div className="flex flex-col gap-1.5 px-1.5 pb-1 pt-0.5">{header}</div>
      {children}
    </div>
  );
}
