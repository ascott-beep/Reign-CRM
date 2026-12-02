"use client";

import { useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatDateMenu, formatMonthYear, formatAuditWhen, londonDateTimeToUtc } from "@/lib/datetime";

/**
 * R6 screen 08's own calendar, replacing native <input type="date">/type="month">
 * everywhere -- those render the browser's own picker UI, which looked different
 * on every machine and couldn't carry the "Today / Next Monday / In a month"
 * quick picks the design calls for.
 *
 * All internal math works on plain {year, month, day} numbers rather than Date
 * objects, so nothing here depends on (or can be thrown off by) the browser's
 * own local timezone -- a Date object is only ever constructed, at UTC midnight,
 * for the instant handed to datetime.ts's London-pinned formatters.
 */

const WEEKDAY_HEADERS = ["M", "T", "W", "T", "F", "S", "S"];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** As the user types digits into the 24-hour time field, insert the ":" after the hour. */
function sanitizeTimeInput(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/** On blur, clamp a typed "H:MM"/"HH:MM" to a valid 24-hour time, or fall back if it's not parseable. */
function clampTime(raw: string, fallback: string): string {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(raw);
  if (!match) return fallback;
  return `${pad2(Math.min(23, Number(match[1])))}:${pad2(Math.min(59, Number(match[2])))}`;
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function mondayFirstWeekday(year: number, month: number, day: number): number {
  const sundayFirst = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (sundayFirst + 6) % 7;
}

function normalizeYearMonth(year: number, month: number): { year: number; month: number } {
  let y = year;
  let m = month;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return { year: y, month: m };
}

function toUtcMidnight(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

type YMD = { year: number; month: number; day: number };

function parseDateValue(value: string | null | undefined): YMD | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

function parseMonthValue(value: string | null | undefined): YMD | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: 1 };
}

function formatDateValue(ymd: YMD): string {
  return `${ymd.year}-${pad2(ymd.month)}-${pad2(ymd.day)}`;
}

function formatMonthValue(ymd: YMD): string {
  return `${ymd.year}-${pad2(ymd.month)}`;
}

function todayYmd(): YMD {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() };
}

function addDaysToYmd(ymd: YMD, days: number): YMD {
  const instant = toUtcMidnight(ymd.year, ymd.month, ymd.day).getTime() + days * 86_400_000;
  const d = new Date(instant);
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate() };
}

function nextMondayYmd(from: YMD): YMD {
  const mondayFirst = mondayFirstWeekday(from.year, from.month, from.day);
  const daysToAdd = mondayFirst === 0 ? 7 : 7 - mondayFirst;
  return addDaysToYmd(from, daysToAdd);
}

function inAMonthYmd(from: YMD): YMD {
  const { year, month } = normalizeYearMonth(from.year, from.month + 1);
  const day = Math.min(from.day, daysInMonth(year, month));
  return { year, month, day };
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

type DateMenuProps = {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  variant?: "date" | "month";
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  "aria-label"?: string;
  hasError?: boolean;
  /**
   * Round 8 fixes #2 (R8CallAdd): Add call notes' Date field is one control
   * showing "Today, 10:30", not a separate date picker and time box --
   * passing these two turns the trigger's label into that combined,
   * London-pinned text and adds a time input inside the same popover.
   * Every other DateMenu call site omits these and is unaffected.
   */
  time?: string;
  onTimeChange?: (time: string) => void;
};

export function DateMenu({
  id,
  name,
  value,
  defaultValue,
  onChange,
  variant = "date",
  placeholder,
  className,
  disabled,
  required,
  "aria-label": ariaLabel,
  hasError,
  time,
  onTimeChange,
}: DateMenuProps) {
  const isControlled = value !== undefined;
  const [uncontrolled, setUncontrolled] = useState<string>(defaultValue ?? "");
  const current = isControlled ? value ?? "" : uncontrolled;

  const [open, setOpen] = useState(false);
  const parsed = variant === "month" ? parseMonthValue(current) : parseDateValue(current);
  const [cursor, setCursor] = useState<YMD>(parsed ?? todayYmd());
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) setCursor(parsed ?? todayYmd());
  }

  function commit(next: YMD) {
    const str = variant === "month" ? formatMonthValue(next) : formatDateValue(next);
    if (!isControlled) setUncontrolled(str);
    onChange?.(str);
    setOpen(false);
  }

  const display = parsed
    ? variant === "month"
      ? formatMonthYear(toUtcMidnight(parsed.year, parsed.month, 1))
      : onTimeChange
        ? formatAuditWhen(londonDateTimeToUtc(formatDateValue(parsed), time ?? "00:00"))
        : formatDateMenu(toUtcMidnight(parsed.year, parsed.month, parsed.day))
    : "";

  return (
    <Popover open={open} onOpenChange={(v) => !disabled && setOpen(v)}>
      {name ? (
        <input
          type="text"
          name={name}
          value={current}
          required={required}
          readOnly
          aria-hidden="true"
          tabIndex={-1}
          className="sr-only"
        />
      ) : null}
      <PopoverTrigger asChild>
        <button
          type="button"
          id={id}
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            "flex h-10 w-full cursor-default items-center justify-between gap-2 rounded-md border bg-[var(--color-surface)] px-3 text-left text-sm text-[var(--color-ink)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:cursor-not-allowed disabled:opacity-50",
            hasError ? "border-[var(--color-warn)]" : "border-[var(--color-border-strong)]",
            className,
          )}
        >
          <span className={cn("truncate", !display && "text-[var(--color-ink-subtle)]")}>
            {display || placeholder || (variant === "month" ? "Pick a month" : "Pick a date")}
          </span>
          <CalendarIcon className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[296px] p-3">
        {variant === "month" ? (
          <MonthGrid cursor={cursor} selected={parsed} onNavigate={setCursor} onSelect={commit} />
        ) : (
          <DayGrid cursor={cursor} selected={parsed} onNavigate={setCursor} onSelect={commit} />
        )}
        {onTimeChange ? (
          <div className="mt-3 flex items-center gap-2 border-t border-[var(--color-line)] pt-3">
            <span className="text-[13px] text-[var(--color-ink2)]">Time</span>
            <input
              // Round 8 fixes #2: a native <input type="time"> renders in
              // whatever 12/24-hour format the browser's own locale picks
              // (en-US shows "05:46 PM"); the lang attribute doesn't
              // override that, so this is a plain masked HH:mm field
              // instead -- always 24-hour, on every machine.
              type="text"
              inputMode="numeric"
              placeholder="17:46"
              value={time ?? ""}
              onChange={(e) => onTimeChange(sanitizeTimeInput(e.target.value))}
              onBlur={(e) => onTimeChange(clampTime(e.target.value, time || "00:00"))}
              aria-label="Time"
              className="h-9 flex-1 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 text-sm text-[var(--color-ink)]"
            />
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function MonthNavHeader({
  label,
  onPrev,
  onNext,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
}) {
  return (
    <div className="mb-2 flex items-center justify-between">
      <button
        type="button"
        onClick={onPrev}
        aria-label="Previous"
        className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-ink2)] hover:bg-[var(--color-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      <span className="text-[13.5px] font-semibold text-[var(--color-ink)]">{label}</span>
      <button
        type="button"
        onClick={onNext}
        aria-label="Next"
        className="flex h-7 w-7 items-center justify-center rounded-md text-[var(--color-ink2)] hover:bg-[var(--color-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  );
}

function DayGrid({
  cursor,
  selected,
  onNavigate,
  onSelect,
}: {
  cursor: YMD;
  selected: YMD | null;
  onNavigate: (ymd: YMD) => void;
  onSelect: (ymd: YMD) => void;
}) {
  const label = `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][cursor.month - 1]} ${cursor.year}`;
  const firstWeekday = mondayFirstWeekday(cursor.year, cursor.month, 1);
  const totalDays = daysInMonth(cursor.year, cursor.month);
  const prevMonth = normalizeYearMonth(cursor.year, cursor.month - 1);
  const daysInPrev = daysInMonth(prevMonth.year, prevMonth.month);

  const cells: { ymd: YMD; outside: boolean }[] = [];
  for (let i = 0; i < firstWeekday; i++) {
    cells.push({ ymd: { ...prevMonth, day: daysInPrev - firstWeekday + 1 + i }, outside: true });
  }
  for (let d = 1; d <= totalDays; d++) {
    cells.push({ ymd: { year: cursor.year, month: cursor.month, day: d }, outside: false });
  }
  const nextMonth = normalizeYearMonth(cursor.year, cursor.month + 1);
  let trailing = 1;
  while (cells.length % 7 !== 0) {
    cells.push({ ymd: { ...nextMonth, day: trailing }, outside: true });
    trailing += 1;
  }

  const today = todayYmd();

  return (
    <div>
      <MonthNavHeader
        label={label}
        onPrev={() => onNavigate({ ...normalizeYearMonth(cursor.year, cursor.month - 1), day: 1 })}
        onNext={() => onNavigate({ ...normalizeYearMonth(cursor.year, cursor.month + 1), day: 1 })}
      />
      <div className="grid grid-cols-7 gap-y-1 text-center">
        {WEEKDAY_HEADERS.map((h, i) => (
          <span key={i} className="text-[11px] font-medium text-[var(--color-muted)]">
            {h}
          </span>
        ))}
        {cells.map(({ ymd, outside }, i) => {
          const isSelected = !!selected && selected.year === ymd.year && selected.month === ymd.month && selected.day === ymd.day;
          const isToday = today.year === ymd.year && today.month === ymd.month && today.day === ymd.day;
          return (
            <button
              key={i}
              type="button"
              onClick={() => onSelect(ymd)}
              className={cn(
                "mx-auto flex h-7 w-7 items-center justify-center rounded-full text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
                outside && "text-[var(--color-ink-subtle)]",
                !outside && !isSelected && "text-[var(--color-ink)] hover:bg-[var(--color-active)]",
                isSelected && "bg-[var(--color-ink)] font-semibold text-[var(--color-surface)]",
                isToday && !isSelected && "border border-[var(--color-border-strong)]",
              )}
            >
              {ymd.day}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        <QuickPick label="Today" onClick={() => onSelect(today)} />
        <QuickPick label="Next Monday" onClick={() => onSelect(nextMondayYmd(today))} />
        <QuickPick label="In a month" onClick={() => onSelect(inAMonthYmd(today))} />
      </div>
    </div>
  );
}

function QuickPick({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-[var(--color-border-strong)] px-3 py-1 text-xs text-[var(--color-ink2)] hover:bg-[var(--color-active)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
    >
      {label}
    </button>
  );
}

function MonthGrid({
  cursor,
  selected,
  onNavigate,
  onSelect,
}: {
  cursor: YMD;
  selected: YMD | null;
  onNavigate: (ymd: YMD) => void;
  onSelect: (ymd: YMD) => void;
}) {
  return (
    <div>
      <MonthNavHeader
        label={String(cursor.year)}
        onPrev={() => onNavigate({ ...cursor, year: cursor.year - 1 })}
        onNext={() => onNavigate({ ...cursor, year: cursor.year + 1 })}
      />
      <div className="grid grid-cols-3 gap-1.5">
        {MONTH_LABELS.map((label, i) => {
          const month = i + 1;
          const isSelected = !!selected && selected.year === cursor.year && selected.month === month;
          return (
            <button
              key={label}
              type="button"
              onClick={() => onSelect({ year: cursor.year, month, day: 1 })}
              className={cn(
                "rounded-md px-2 py-2 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]",
                isSelected ? "bg-[var(--color-ink)] font-semibold text-[var(--color-surface)]" : "text-[var(--color-ink)] hover:bg-[var(--color-active)]",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
