"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type Option = { value: string; label: string };

/**
 * O6: a single-value picker with type-to-filter over a static option list
 * (the country pickers had no search at all). Enter only ever picks the top
 * match, never submits the surrounding form -- the same rule as every other
 * combobox/tag box on this form (O1).
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Search",
  name,
  id,
  "aria-label": ariaLabel,
}: {
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  name?: string;
  id?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const selectedLabel = options.find((o) => o.value === value)?.label ?? "";

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const q = query.trim().toLowerCase();
  const matches = q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;

  function select(v: string) {
    onChange(v);
    setQuery("");
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (matches[0]) select(matches[0].value);
  }

  return (
    <div ref={containerRef} className="relative">
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <div className="relative flex h-10 items-center rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)] focus-within:ring-2 focus-within:ring-[var(--color-accent)]">
        <input
          id={id}
          aria-label={ariaLabel}
          value={open ? query : selectedLabel}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent outline-none placeholder:text-[var(--color-ink-subtle)]"
        />
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
      </div>
      {open ? (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] shadow-[var(--shadow-overlay)]">
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-sm text-[var(--color-ink-subtle)]">No matches</div>
          ) : (
            matches.map((o) => (
              <button
                key={o.value}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => select(o.value)}
                className={cn("flex w-full items-center px-3 py-2 text-left text-sm hover:bg-[var(--color-active)]", o.value === value && "bg-[var(--color-active)]")}
              >
                {o.label}
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
