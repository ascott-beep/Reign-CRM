"use client";

import { useRouter } from "next/navigation";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown } from "lucide-react";
import { initials } from "@/lib/utils";
import { cn } from "@/lib/utils";

export type PersonOption = { id: string; firstName: string; lastName: string };

/**
 * Round 5 screen 12 / Round 6 T6 — which teammate's tasks the "To do"/
 * "Upcoming"/"Done" lists are scoped to. Only rendered when the Mine/Team
 * toggle is on Team (the page decides that, not this component): there's
 * nothing to pick while viewing your own tasks, so this used to show
 * redundantly next to "Mine" too, duplicating the toggle it sits beside.
 */
export function PersonFilter({
  options,
  selectedId,
  query,
}: {
  options: PersonOption[];
  selectedId: string | null;
  query: Record<string, string>;
}) {
  const router = useRouter();

  const selected = options.find((o) => o.id === selectedId) ?? null;
  const label = selected ? `${selected.firstName} ${selected.lastName}` : "Everyone";

  function go(personId: string | null) {
    const params = new URLSearchParams(query);
    params.set("view", "team");
    if (personId) params.set("person", personId);
    else params.delete("person");
    router.push(`/tasks?${params.toString()}`);
  }

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="flex h-9 items-center gap-2 rounded-control border border-[var(--color-line)] bg-[var(--color-card)] px-2.5 text-[13px] text-[var(--color-ink)]"
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-navy)] text-[10px] font-semibold text-[var(--color-navy-ink)]">
            {selected ? initials(selected.firstName, selected.lastName) : "?"}
          </span>
          {label}
          <ChevronDown className="h-3.5 w-3.5 text-[var(--color-muted)]" strokeWidth={1.8} />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={6}
          className="z-50 min-w-[180px] overflow-hidden rounded-md border border-[var(--color-line)] bg-[var(--color-card)] p-1 shadow-[var(--shadow-overlay)]"
        >
          <DropdownMenu.Item
            onSelect={() => go(null)}
            className={cn(
              "cursor-pointer rounded-sm px-2 py-1.5 text-[13px] outline-none",
              !selectedId ? "bg-[var(--color-active)] text-[var(--color-ink)]" : "text-[var(--color-ink2)] hover:bg-[var(--color-active)]",
            )}
          >
            Everyone
          </DropdownMenu.Item>
          <div className="my-1 h-px bg-[var(--color-line)]" />
          {options.map((option) => (
            <DropdownMenu.Item
              key={option.id}
              onSelect={() => go(option.id)}
              className={cn(
                "cursor-pointer rounded-sm px-2 py-1.5 text-[13px] outline-none",
                selectedId === option.id ? "bg-[var(--color-active)] text-[var(--color-ink)]" : "text-[var(--color-ink2)] hover:bg-[var(--color-active)]",
              )}
            >
              {option.firstName} {option.lastName}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
