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
};

/**
 * Round 8 Part A: the fixed-size card shell shared by the Opportunities,
 * Mandates and Candidates boards — 128px tall whatever the content, a
 * non-text cursor, and a footer slot pinned to the bottom. Before this,
 * each board defined its own copy of this exact box (same height, same
 * border/background/radius, same "mt-auto border-t" footer trick) with
 * only the content inside actually differing. Drag-related props (ref,
 * style, dnd-kit's `listeners`/`attributes`) are passed straight through
 * via the normal HTML attribute spread, so a board that doesn't support
 * dragging (Mandates) just doesn't pass any.
 */
export const BoardCard = forwardRef<HTMLDivElement, BoardCardProps>(function BoardCard(
  { isDragging, draggingClassName, footer, footerClassName, className, children, ...rest },
  ref,
) {
  return (
    <div
      ref={ref}
      {...rest}
      className={cn(
        "box-border flex h-[128px] w-full cursor-default select-none flex-col gap-1 overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-3 text-[var(--color-ink)]",
        isDragging && draggingClassName,
        className,
      )}
    >
      {children}
      {footer ? <div className={cn("mt-auto flex items-center justify-between gap-2 border-t border-[var(--color-line)] pt-2", footerClassName)}>{footer}</div> : null}
    </div>
  );
});
