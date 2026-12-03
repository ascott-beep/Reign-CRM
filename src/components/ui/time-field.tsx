"use client";

import { cn } from "@/lib/utils";

/**
 * Round 9 bug 9: a native <input type="time"> renders in whatever 12/24-hour
 * format the browser's own locale picks (en-US shows "05:46 PM"), and
 * neither the input's own `lang` attribute nor the document's `<html lang>`
 * changes that in Chromium -- confirmed directly, it's the browser/OS locale,
 * not the page's `lang`. So this is a plain masked HH:mm text field instead,
 * always 24-hour, on every machine. Shared by date-menu.tsx (paired with its
 * own date popover) and anywhere else a time-only field is needed.
 */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function sanitizeTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

export function clampTime(raw: string, fallback: string): string {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(raw);
  if (!match) return fallback;
  return `${pad2(Math.min(23, Number(match[1])))}:${pad2(Math.min(59, Number(match[2])))}`;
}

export function TimeField({
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
  placeholder = "17:46",
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  "aria-label"?: string;
  placeholder?: string;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(sanitizeTimeInput(e.target.value))}
      onBlur={(e) => onChange(clampTime(e.target.value, value || "00:00"))}
      aria-label={ariaLabel}
      className={cn(
        "h-10 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
        className,
      )}
    />
  );
}
