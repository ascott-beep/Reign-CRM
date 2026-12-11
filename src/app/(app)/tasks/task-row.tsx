"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { cn, initials } from "@/lib/utils";
import { formatShortDate, formatShortWeekdayOrdinal } from "@/lib/datetime";
import { TaskMoreMenu } from "./task-more-menu";
import type { TaskWithLinks } from "./page";

export function linkedRecordText(t: TaskWithLinks): string | null {
  if (t.mandates[0]) return `${t.mandates[0].mandate.hiringOrganization.name} · ${t.mandates[0].mandate.title}`;
  if (t.candidateProcesses[0]) {
    const p = t.candidateProcesses[0].candidateProcess;
    return `${p.candidatePerson.firstName} ${p.candidatePerson.lastName} · ${p.mandate.title}`;
  }
  if (t.opportunities[0]) return t.opportunities[0].opportunity.name;
  if (t.organizations[0]) return t.organizations[0].organization.name;
  if (t.people[0]) return `${t.people[0].person.firstName} ${t.people[0].person.lastName}`;
  if (t.intelligenceItems[0]) return t.intelligenceItems[0].intelligenceItem.title;
  return null;
}

/** Done when: "task title with linked record underneath... clickable" -- the record that line opens. */
export function linkedRecordHref(t: TaskWithLinks): string | null {
  if (t.mandates[0]) return `/mandates/${t.mandates[0].mandateId}`;
  if (t.candidateProcesses[0]) return `/mandates/${t.candidateProcesses[0].candidateProcess.mandateId}`;
  if (t.opportunities[0]) return `/opportunities/${t.opportunities[0].opportunityId}`;
  if (t.organizations[0]) return `/organisations/${t.organizations[0].organizationId}`;
  if (t.people[0]) return `/people/${t.people[0].personId}`;
  if (t.intelligenceItems[0]) return `/intelligence/${t.intelligenceItems[0].intelligenceItemId}`;
  return null;
}

/** "3rd Aug" for Overdue/Later, "Fri 11th" for This week -- nothing for Today, since the group already says that. */
export function taskDateText(t: TaskWithLinks, groupKey: string): string {
  if (groupKey === "today") return "";
  if (groupKey === "thisWeek") return formatShortWeekdayOrdinal(t.dueDate);
  return formatShortDate(t.dueDate);
}

export function TaskRow({
  t,
  groupKey,
  completed,
  fadingOut,
  showOwner,
  users,
  onToggle,
  isFirst = false,
}: {
  t: TaskWithLinks;
  groupKey: string;
  completed: boolean;
  /** Round 11 Pack B item 2: ticking fills the box and fades the row to ~45% rather than striking it through; the row itself disappears a moment later (owned by the parent board, which keeps rendering it faded until then). */
  fadingOut: boolean;
  showOwner: boolean;
  users: { id: string; firstName: string; lastName: string }[];
  onToggle: (completed: boolean) => void;
  /** Round 11 Pack B fix 2: no line under the group title -- the row divider only ever sits between two rows. */
  isFirst?: boolean;
}) {
  const linked = linkedRecordText(t);
  const href = linkedRecordHref(t);
  const dateText = taskDateText(t, groupKey);

  return (
    <div className={cn("group flex items-stretch gap-4 transition-opacity duration-500", fadingOut ? "opacity-45" : "opacity-100")}>
      <div className="flex shrink-0 items-center pl-5">
        <button
          type="button"
          aria-label={completed ? "Mark as not done" : "Mark as done"}
          onClick={() => onToggle(!completed)}
          className={cn(
            "flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[4px] border-[1.5px]",
            completed ? "border-[var(--color-navy)] bg-[var(--color-navy)] text-[var(--color-navy-ink)]" : "border-[var(--color-muted)] text-transparent",
          )}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </button>
      </div>
      <div className="relative flex min-w-0 flex-1 items-center gap-4 py-3 pr-5 text-[13.5px]">
        {/* Done when: "thin divider between rows starts at task text, not box edge" -- an inset line, not a border on the column itself (which would run through this column's own right padding out to the box's true edge): it starts at the column's left edge (the task text's own left edge) and ends at the column's inner padding boundary (right-5 matches the column's own pr-5), not the card's outer edge. Never drawn above the group's first row, so no line ever sits under the group title. */}
        {!isFirst ? <div className="absolute left-0 right-5 top-0 border-t border-[var(--color-line)]" /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-[var(--color-ink)]">{t.title}</div>
          {linked ? (
            href ? (
              <Link href={href} className="mt-0.5 block truncate text-xs text-[var(--color-muted)] no-underline hover:underline">
                {linked}
              </Link>
            ) : (
              <div className="mt-0.5 truncate text-xs text-[var(--color-muted)]">{linked}</div>
            )
          ) : null}
        </div>
        {/* Done when: "dates ... share right edge" with the Add-a-task hint and Show completed -- the hover-only ⋯ menu floats inside this column's own right padding instead of reserving flow space that would push the date off that shared edge. */}
        <span className="shrink-0 text-right text-[13px] text-[var(--color-muted)]">{dateText}</span>
        <div className={cn("absolute top-1/2 -translate-y-1/2", showOwner ? "right-[60px]" : "right-5")}>
          <TaskMoreMenu task={t} users={users} />
        </div>
        {showOwner ? (
          <span
            title={`${t.assignedUser.firstName} ${t.assignedUser.lastName}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-navy)] text-[10px] font-semibold text-[var(--color-navy-ink)]"
          >
            {initials(t.assignedUser.firstName, t.assignedUser.lastName)}
          </span>
        ) : null}
      </div>
    </div>
  );
}
