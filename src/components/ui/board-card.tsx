import { forwardRef, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type BoardCardProps = Omit<HTMLAttributes<HTMLDivElement>, "className"> & {
  className?: string;
  /** True while dnd-kit is dragging this card; combined with `draggingClassName` for the board's own feedback (an opacity drop, a shadow, ...). */
  isDragging?: boolean;
  draggingClassName?: string;
  /** Pinned to the card's bottom edge with `mt-auto`, below a top divider, whatever the content above it takes up. */
  footer?: ReactNode;
  /** Extra classes for the footer row — each board sets its own text size/colour here, since that's content styling, not shell. */
  footerClassName?: string;
  /**
   * Round 11 Pack C (C1/C10): a *minimum* height in px, not a fixed one — longer
   * content makes the card taller instead of being cut off. Opportunities pass
   * 168, Mandates 184. Defaults to the pre-Pack-C fixed-card figure for any
   * other caller (the Candidates board, unchanged by this pack).
   */
  minHeightPx?: number;
  /** Round 11 Pack C (C1): 14px/12px-bottom padding and 8px corners for Opportunities and Mandates. Defaults to the pre-Pack-C figures (the Candidates board, unchanged by this pack). */
  paddingClassName?: string;
  roundedClassName?: string;
};

/**
 * Round 8 Part A: the card shell shared by the Opportunities, Mandates and
 * Candidates boards — a non-text cursor and a footer slot pinned to the
 * bottom, whatever the content above it takes up. Before this, each board
 * defined its own copy of this exact box with only the content inside
 * actually differing. Drag-related props (ref, style, dnd-kit's
 * `listeners`/`attributes`) are passed straight through via the normal HTML
 * attribute spread, so a board that doesn't support dragging (Mandates)
 * just doesn't pass any.
 *
 * Round 11 Pack C (C1/C10): was a fixed 128px with overflow-hidden, which
 * cut text; every card in this pack must show everything in full and only
 * share a *minimum* height, growing for longer content instead of clipping it.
 */
export const BoardCard = forwardRef<HTMLDivElement, BoardCardProps>(function BoardCard(
  { isDragging, draggingClassName, footer, footerClassName, minHeightPx = 128, paddingClassName = "p-3", roundedClassName = "rounded-[6px]", className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      style={{ minHeight: minHeightPx }}
      className={cn(
        "box-border flex w-full cursor-default select-none flex-col gap-1 border border-[var(--color-line)] bg-[var(--color-card)] text-[var(--color-ink)]",
        roundedClassName,
        paddingClassName,
        isDragging && draggingClassName,
        className,
      )}
    >
      {children}
      {footer ? <div className={cn("mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2", footerClassName)}>{footer}</div> : null}
    </div>
  );
});
