import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Round 6 Part A items 2/8 (P1, P2) — R6 screen 08: a red line at the top of
 * a form card when a save fails, whether that's validation (field errors
 * the form already marks individually) or a server-side error (a plain
 * English reason). Shared across every form so no form can fail silently.
 */
export function FormErrorBanner({ message, errorCount, className }: { message?: string; errorCount?: number; className?: string }) {
  if (!message && !errorCount) return null;
  const text = message ?? (errorCount === 1 ? "Couldn't save. Check the field marked below." : `Couldn't save. Check the ${errorCount} fields marked below.`);
  return (
    <div
      role="alert"
      className={cn(
        "flex items-center gap-2.5 rounded-[6px] border border-[var(--color-status-danger-ink)]/30 bg-[var(--color-status-danger-bg)] px-4 py-2.5 text-[13.5px] text-[var(--color-status-danger-ink)]",
        className,
      )}
    >
      <Flag className="h-4 w-4 shrink-0" strokeWidth={1.8} />
      <span>{text}</span>
    </div>
  );
}

/** The red message under a single bad field, and the border class to put on the field itself. */
export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-[var(--color-status-danger-ink)]">{message}</p>;
}

export const FIELD_ERROR_BORDER = "border-[var(--color-status-danger-ink)] focus-visible:ring-[var(--color-status-danger-ink)]";
