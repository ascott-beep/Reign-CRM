"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { TimelineItem } from "@/lib/timeline";
import { Timeline } from "@/components/ui/timeline";
import { searchTranscriptsAction } from "@/app/(app)/call-notes/search-action";

function localMatch(item: TimelineItem, q: string): boolean {
  if (item.kind === "activity") return Boolean(item.subject?.toLowerCase().includes(q) || item.summary?.toLowerCase().includes(q));
  if (item.kind === "task") return item.title.toLowerCase().includes(q);
  if (item.kind === "file") return item.displayName.toLowerCase().includes(q);
  return (item.fromLabel ?? "").toLowerCase().includes(q) || item.toLabel.toLowerCase().includes(q);
}

/**
 * Round 8 Part E "Add a search box at the top of the Timeline tab ('Search
 * this timeline and transcripts') that filters the visible Timeline entries
 * AND searches transcript text": the visible-entries half is plain
 * client-side filtering of the items already on the page; the transcript
 * half calls the tsvector-backed search action and widens the filter to
 * include any activity id it returns, even when the entry's own
 * subject/summary didn't locally match.
 */
export function TimelineSearchBox({ items, emptyLabel, children }: { items: TimelineItem[]; emptyLabel: string; /** Rendered above the entries, unaffected by the filter (e.g. the quick-log buttons row). */ children?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  const [transcriptMatchIds, setTranscriptMatchIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const trimmed = query.trim();
    // Empty query: `filtered` below already short-circuits to the full list
    // regardless of transcriptMatchIds, so there's nothing to fetch or reset.
    if (!trimmed) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      searchTranscriptsAction(trimmed).then((ids) => {
        if (!cancelled) setTranscriptMatchIds(new Set(ids));
      });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => localMatch(item, q) || (item.kind === "activity" && transcriptMatchIds.has(item.id)));
  }, [items, query, transcriptMatchIds]);

  return (
    <div className="flex flex-col gap-3.5">
      <label className="flex h-10 items-center gap-2.5 rounded-md border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3">
        <Search className="h-4 w-4 text-[var(--color-muted)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search this timeline and transcripts"
          aria-label="Search this timeline and transcripts"
          className="flex-1 border-0 bg-transparent text-sm text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-subtle)]"
        />
      </label>
      {children}
      <Timeline items={filtered} emptyLabel={emptyLabel} />
    </div>
  );
}
