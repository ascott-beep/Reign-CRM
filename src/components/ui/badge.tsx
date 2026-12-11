import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

/**
 * Round 11 B7: "No coloured states anywhere" -- this used to have five
 * tones (neutral, success, warning, danger, info), each its own colour, so
 * a Badge could say "this is good/bad/late" by colour alone. Down to one
 * neutral grey style and a plain outline; every place a Badge said
 * something with colour now says it in the word instead ("Overdue",
 * "Paid", "Connected"). The exceptions that stay coloured per the brief
 * (the Overview figures, the Market signals tag, Atlas blue links/buttons,
 * red on destructive buttons) are never done through Badge.
 */
const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-tag border px-[10px] py-[3px] text-[11.5px] font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-[var(--color-status-neutral-bg)] text-[var(--color-status-neutral-ink)] border-transparent",
        outline: "border-[var(--color-border-strong)] text-[var(--color-ink-muted)]",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, tone, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ tone, className }))} {...props} />;
}

export { Badge, badgeVariants };
