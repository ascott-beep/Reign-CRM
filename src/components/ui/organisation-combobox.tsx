"use client";

import { useEffect, useRef, useState } from "react";
import { Building2, Plus, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { quickCreateOrganizationAction } from "@/app/(app)/organisations/actions";

type OrgResult = { id: string; name: string; typeLabel?: string };

/**
 * Round 4 screens 26/27: "Organisation is a search box. Typing a new name
 * offers 'Add X as a new organisation' at the bottom of the list." Shared by
 * the person form (screen 26) and any other form that links to an
 * organisation; selecting the "Add new" row creates a bare org (name only)
 * immediately so the picker always ends on a real id, rather than deferring
 * creation to the parent form's own submit.
 */
export function OrganisationCombobox({
  name,
  defaultId,
  defaultName,
  placeholder = "Search",
  onNameChange,
  onSelect,
}: {
  name: string;
  defaultId?: string | null;
  defaultName?: string | null;
  placeholder?: string;
  /** Fires with the current text whenever it changes -- e.g. for a live "Client · Role" name suggestion elsewhere on the same form. */
  onNameChange?: (name: string) => void;
  /** Fires with the picked organisation's id whenever a result (or a quick-created org) is selected -- Round 6 P6's "owned by" lookup needs the id, not just the display name. */
  onSelect?: (org: { id: string; name: string }) => void;
}) {
  const [selectedId, setSelectedId] = useState(defaultId ?? "");
  const [query, setQuery] = useState(defaultName ?? "");

  useEffect(() => {
    onNameChange?.(defaultName ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<OrgResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  // Round 9 bug 4: the search is debounced from the input's own onChange/
  // onFocus (same pattern as ask-atlas-provider.tsx's handleQueryChange)
  // rather than a useEffect keyed on query/open -- an effect's first act
  // being a synchronous setLoading(true) on every run risks a cascading
  // render for no benefit here, since the fetch it kicks off is the actual
  // side effect, not the loading flag itself.
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current); }, []);

  function triggerSearch(nextQuery: string) {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    const trimmed = nextQuery.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    // Loading starts now (covering the debounce too), not once the fetch
    // itself begins -- otherwise "Add as a new organisation" shows for that
    // whole window before any real result has had a chance to.
    setLoading(true);
    searchDebounceRef.current = setTimeout(() => {
      fetch(`/api/organizations/search?q=${encodeURIComponent(trimmed)}`)
        .then((r) => r.json())
        .then((d: { results: OrgResult[] }) => setResults(d.results ?? []))
        .catch(() => setResults([]))
        .finally(() => setLoading(false));
    }, 200);
  }

  function select(org: OrgResult) {
    setSelectedId(org.id);
    setQuery(org.name);
    setOpen(false);
    onNameChange?.(org.name);
    onSelect?.({ id: org.id, name: org.name });
  }

  async function addNew() {
    const name = query.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const org = await quickCreateOrganizationAction(name);
      select(org);
    } finally {
      setCreating(false);
    }
  }

  const exactMatch = results.some((r) => r.name.toLowerCase() === query.trim().toLowerCase());

  // Round 6 Part A item 3 (O1): Enter here must only pick a result, never
  // submit the surrounding form. Creating a new organisation still needs an
  // explicit click on "Add as new organisation", not an Enter press.
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (results[0]) select(results[0]);
  }

  return (
    <div ref={containerRef} className="relative">
      <input type="hidden" name={name} value={selectedId} />
      <div className="relative flex h-10 items-center rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 text-sm text-[var(--color-ink)] focus-within:ring-2 focus-within:ring-[var(--color-accent)]">
        <Building2 className="mr-2 h-[15px] w-[15px] shrink-0 text-[var(--color-ink-subtle)]" />
        <input
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            triggerSearch(query);
          }}
          onChange={(e) => {
            const next = e.target.value;
            setQuery(next);
            setSelectedId("");
            setOpen(true);
            triggerSearch(next);
          }}
          onKeyDown={onKeyDown}
          className="w-full bg-transparent outline-none placeholder:text-[var(--color-ink-subtle)]"
        />
      </div>

      {open && query.trim() ? (
        <div className="absolute z-20 mt-1 w-full overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] shadow-[var(--shadow-overlay)]">
          {loading ? (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-[var(--color-ink-subtle)]">
              <Loader2 className="h-[14px] w-[14px] shrink-0 animate-spin" />
              Searching
            </div>
          ) : (
            <>
              {results.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => select(o)}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-[var(--color-active)]"
                >
                  <Building2 className="h-[14px] w-[14px] shrink-0 text-[var(--color-ink-subtle)]" />
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">{o.typeLabel}</span>
                </button>
              ))}
              {!exactMatch ? (
                <button
                  type="button"
                  onClick={addNew}
                  disabled={creating}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--color-ai-icon)] hover:bg-[var(--color-ai-bg)]",
                    results.length > 0 && "border-t border-[var(--color-line)]",
                  )}
                >
                  {creating ? <Loader2 className="h-[14px] w-[14px] shrink-0 animate-spin" /> : <Plus className="h-[14px] w-[14px] shrink-0" />}
                  Add &ldquo;{query.trim()}&rdquo; as a new organisation
                </button>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
