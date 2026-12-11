"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";

type Option = { value: string; label: string };

/**
 * Round 11 Pack C review (items 9/10): a proper multi-select dropdown --
 * chosen options show as removable chips inside the field itself, not as a
 * separate row of toggle buttons below it (PillSelect). Mirrors
 * SearchableSelect's own open/filter/outside-click behaviour, but keeps the
 * dropdown open after a pick so several can be chosen in one go.
 */
export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = "Search",
  name,
  id,
  "aria-label": ariaLabel,
}: {
  options: readonly Option[];
  value: string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  name?: string;
  id?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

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
  const available = options.filter((o) => !value.includes(o.value));
  const matches = q ? available.filter((o) => o.label.toLowerCase().includes(q)) : available;

  function add(v: string) {
    onChange([...value, v]);
    setQuery("");
  }

  function remove(v: string) {
    onChange(value.filter((x) => x !== v));
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      if (matches[0]) add(matches[0].value);
    } else if (e.key === "Backspace" && query === "" && value.length > 0) {
      const last = value[value.length - 1];
      if (last) remove(last);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      {name ? value.map((v) => <input key={v} type="hidden" name={name} value={v} />) : null}
      <div
        onClick={() => setOpen(true)}
        className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-2.5 py-1.5 text-sm text-[var(--color-ink)] focus-within:ring-2 focus-within:ring-[var(--color-accent)]"
      >
        {value.map((v) => {
          const opt = options.find((o) => o.value === v);
          return (
            <span key={v} className="flex items-center gap-1 rounded-[4px] bg-[var(--color-chip)] px-2 py-0.5 text-[12.5px] text-[var(--color-ink)]">
              {opt?.label ?? v}
              <button type="button" onClick={(e) => { e.stopPropagation(); remove(v); }} aria-label={`Remove ${opt?.label ?? v}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          id={id}
          aria-label={ariaLabel}
          value={query}
          placeholder={value.length === 0 ? placeholder : ""}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="min-w-[60px] flex-1 bg-transparent outline-none placeholder:text-[var(--color-ink-subtle)]"
        />
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
      </div>
      {open && matches.length > 0 ? (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] shadow-[var(--shadow-overlay)]">
          {matches.map((o) => (
            <button
              key={o.value}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => add(o.value)}
              className="flex w-full items-center px-3 py-2 text-left text-sm hover:bg-[var(--color-active)]"
            >
              {o.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
