import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { step: 1, label: "Upload" },
  { step: 2, label: "Match columns" },
  { step: 3, label: "Review" },
] as const;

export function StepIndicator({ current }: { current: 1 | 2 | 3 }) {
  return (
    <div className="mb-6 flex items-center gap-2.5">
      {STEPS.map((s, i) => {
        const done = s.step < current;
        const active = s.step === current;
        return (
          <div key={s.step} className="flex items-center gap-2.5">
            {i > 0 ? <div className="h-px w-10 bg-[var(--color-line)]" /> : null}
            <div className="flex items-center gap-2">
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-medium",
                  done || active ? "bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "border border-[var(--color-border-strong)] text-[var(--color-ink-subtle)]",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.step}
              </span>
              <span className={cn("text-[13.5px]", active ? "font-medium text-[var(--color-ink)]" : "text-[var(--color-ink-subtle)]")}>{s.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
