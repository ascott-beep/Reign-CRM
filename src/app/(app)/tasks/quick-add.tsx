"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CornerDownLeft, Plus } from "lucide-react";
import { quickAddTaskAction } from "./actions";
import { useToast } from "@/components/shell/toast-provider";
import { formatShortWeekdayDate } from "@/lib/datetime";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** Reads a trailing date phrase off the end of plain English text; everything before it becomes the task title. */
function parseDueDate(text: string): { title: string; dueDate: Date } {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const lower = text.toLowerCase();

  const patterns: { regex: RegExp; resolve: (match: RegExpMatchArray) => Date }[] = [
    { regex: /\btoday\b\.?$/, resolve: () => today },
    { regex: /\btomorrow\b\.?$/, resolve: () => new Date(today.getTime() + 24 * 60 * 60 * 1000) },
    {
      regex: /\bin (\d+) days?\b\.?$/,
      resolve: (m) => new Date(today.getTime() + Number(m[1]) * 24 * 60 * 60 * 1000),
    },
    {
      regex: new RegExp(`\\bnext (${WEEKDAYS.join("|")})\\b\\.?$`),
      resolve: (m) => {
        const target = WEEKDAYS.indexOf(m[1]!);
        const diff = ((target - today.getDay() + 7) % 7) + 7;
        return new Date(today.getTime() + diff * 24 * 60 * 60 * 1000);
      },
    },
    {
      regex: new RegExp(`\\b(${WEEKDAYS.join("|")})\\b\\.?$`),
      resolve: (m) => {
        const target = WEEKDAYS.indexOf(m[1]!);
        const diff = ((target - today.getDay() + 7) % 7) || 7;
        return new Date(today.getTime() + diff * 24 * 60 * 60 * 1000);
      },
    },
  ];

  for (const p of patterns) {
    const match = lower.match(p.regex);
    if (match) {
      return { title: text.slice(0, match.index).trim().replace(/[,.]$/, ""), dueDate: p.resolve(match) };
    }
  }
  return { title: text.trim(), dueDate: today };
}

/** Round 6 T3: "Call Testy…"/"Email…"/"Meeting…" at the start of the typed text picks the matching task type; anything else keeps the old default (Other). */
const VERB_TYPES: Record<string, string> = { call: "CALL", email: "EMAIL", meeting: "MEETING" };

function detectType(text: string): string {
  const match = /^([a-z]+)\b/i.exec(text.trim());
  if (!match) return "OTHER";
  return VERB_TYPES[match[1]!.toLowerCase()] ?? "OTHER";
}

export function QuickAddTask({ currentUserId }: { currentUserId: string }) {
  const [value, setValue] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  function submit() {
    const trimmed = value.trim();
    if (!trimmed) return;
    const { title, dueDate } = parseDueDate(trimmed);
    const type = detectType(trimmed);
    setValue("");
    startTransition(async () => {
      const result = await quickAddTaskAction({ title, type, dueDate: dueDate.toISOString(), assignedUserId: currentUserId });
      router.refresh();

      // Round 6 T2: the quick add box only ever shows on the "To do" tab, so
      // tell the user where the task actually landed when that's somewhere
      // else, with a link straight to it.
      const jumpParams = new URLSearchParams(searchParams.toString());
      jumpParams.set("tab", result.tab);
      const landedElsewhere = result.tab !== "todo";

      showToast({
        kind: "success",
        title: `Task added for ${formatShortWeekdayDate(result.dueDate)}`,
        actionLabel: landedElsewhere ? "View" : undefined,
        onAction: landedElsewhere ? () => router.push(`/tasks?${jumpParams.toString()}`) : undefined,
      });
    });
  }

  return (
    <div className="flex h-11 items-center gap-2.5 rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-3.5">
      <Plus className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
        disabled={pending}
        placeholder="Add a task"
        className="flex-1 border-0 bg-transparent text-sm text-[var(--color-ink)] outline-none placeholder:text-[var(--color-muted)]"
      />
      <CornerDownLeft className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
    </div>
  );
}
