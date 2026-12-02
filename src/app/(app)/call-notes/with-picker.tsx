"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { initials, cn } from "@/lib/utils";

export type PersonOption = { id: string; firstName: string; lastName: string };

/**
 * Round 8 Part E "Add call notes" pop-up's "With" field (R8CallAdd): chips
 * with avatar initials, "Add someone" trailing input. Same chip-box
 * interaction `TagBox` (src/components/ui/tag-box.tsx) already established
 * elsewhere in this app (remove on backspace/click, type-ahead dropdown,
 * Enter never submits the form) -- this is that same shape with an avatar
 * per chip and a plain workspace-people list behind it (the same "load the
 * whole list, filter client side" pattern `SearchableSelect`/`mandate-form`'s
 * person pickers already use) instead of `TagBox`'s plain string options.
 */
export function WithPicker({ people, value, onChange }: { people: PersonOption[]; value: string[]; onChange: (value: string[]) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);

  const nameOf = (id: string) => {
    const p = people.find((x) => x.id === id);
    return p ? `${p.firstName} ${p.lastName}` : "";
  };

  const matches = people.filter((p) => !value.includes(p.id) && `${p.firstName} ${p.lastName}`.toLowerCase().includes(query.trim().toLowerCase()));

  function add(id: string) {
    onChange([...value, id]);
    setQuery("");
    setOpen(false);
  }
  function remove(id: string) {
    onChange(value.filter((v) => v !== id));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (matches[0]) add(matches[0].id);
    } else if (e.key === "Backspace" && !query && value.length > 0) {
      remove(value[value.length - 1]!);
    }
  }

  return (
    <div className="relative">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2 py-1.5">
        {value.map((id) => {
          const p = people.find((x) => x.id === id);
          return (
            <span key={id} className="flex h-7 items-center gap-1.5 rounded-full bg-[var(--color-chip)] pl-1 pr-2 text-[12.5px] text-[var(--color-ink)]">
              <Avatar className="h-5 w-5">
                <AvatarFallback className="text-[9px]">{p ? initials(p.firstName, p.lastName) : "?"}</AvatarFallback>
              </Avatar>
              {nameOf(id)}
              <button type="button" onClick={() => remove(id)} aria-label={`Remove ${nameOf(id)}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder={value.length === 0 ? "Add someone" : "Add someone"}
          aria-label="Add someone"
          className="h-7 min-w-[110px] flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-[var(--color-ink-subtle)]"
        />
      </div>
      {open && matches.length > 0 ? (
        <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] shadow-[var(--shadow-overlay)]">
          {matches.slice(0, 20).map((p, i) => (
            <button
              key={p.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(p.id)}
              className={cn("flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm hover:bg-[var(--color-active)]", i > 0 && "border-t border-[var(--color-line)]")}
            >
              <Avatar className="h-6 w-6">
                <AvatarFallback className="text-[10px]">{initials(p.firstName, p.lastName)}</AvatarFallback>
              </Avatar>
              {p.firstName} {p.lastName}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
