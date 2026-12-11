"use client";

import { cn } from "@/lib/utils";

/**
 * Round 11 B4/B6: a plain bordered row of text buttons, not a pill toggle --
 * a thin divider sits between two options that are both unselected, and
 * disappears on either side of whichever one is selected (so the selected
 * block reads as one unbroken shape).
 */
export function TypeToggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label ?? "Type"} className="inline-flex self-start overflow-hidden rounded-md border border-[var(--color-line)]">
      {options.map((o, i) => {
        const selected = value === o.value;
        const next = options[i + 1];
        const nextSelected = next ? value === next.value : false;
        const showDivider = i < options.length - 1 && !selected && !nextSelected;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "h-10 px-5 text-[13.5px] transition-colors",
              selected ? "bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "bg-[var(--color-card)] text-[var(--color-ink)]",
              showDivider && "border-r border-[var(--color-line)]",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
