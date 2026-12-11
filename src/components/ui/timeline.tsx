"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Phone,
  Mail,
  Users,
  Share2,
  MessageCircle,
  StickyNote,
  Video,
  RefreshCw,
  Zap,
  Activity as ActivityIcon,
  CheckCircle2,
  Circle,
  Clock,
  Paperclip,
  Lock,
  FileText,
  MoreHorizontal,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { formatTime, formatDateTimeComma, isTodayInLondon, isYesterdayInLondon } from "@/lib/datetime";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { ActivityPrivacyToggle } from "@/components/ui/activity-privacy-toggle";
import { TimelineItemMenu } from "@/components/ui/timeline-item-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { DeleteDialog } from "@/components/shell/delete-dialog";
import { CvFullscreenPreviewDialog } from "@/app/(app)/people/[id]/cv-preview-dialog";
import type { TimelineItem } from "@/lib/timeline";
import { looksLikeRawTranscriptDump } from "@/lib/call-summary-quality";

/** Round 11 Pack B item 2 -- "the same Delete" the Tasks page's own rows got, on a completed/cancelled task shown in a record's timeline. */
function TaskTimelineMenu({ taskId, taskTitle }: { taskId: string; taskTitle: string }) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="More actions"
            title="More actions"
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[var(--color-ink-subtle)] hover:bg-[var(--color-active)] hover:text-[var(--color-ink)]"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-[var(--color-status-danger-ink)]">
            <Trash2 className="h-3.5 w-3.5" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleteOpen ? <DeleteDialog type="TASK" id={taskId} recordLabel={taskTitle} onClose={() => setDeleteOpen(false)} /> : null}
    </>
  );
}

/** Round 10 item 5 -- the ⋯ menu (Edit/Delete) applies to the activity types the brief names: note, email, call, meeting. Other activity types (e.g. a synced calendar update) aren't user-authored the same way, so they're left alone. */
const MENU_ACTIVITY_TYPES = new Set(["NOTE", "EMAIL", "CALL", "MEETING"]);

const ACTIVITY_ICONS: Record<string, LucideIcon> = {
  CALL: Phone,
  EMAIL: Mail,
  MEETING: Users,
  LINKEDIN_MESSAGE: Share2,
  WHATSAPP: MessageCircle,
  NOTE: StickyNote,
  INTERVIEW: Video,
  INTERNAL_UPDATE: RefreshCw,
  SYSTEM_EVENT: Zap,
  OTHER: ActivityIcon,
};

function friendlyDate(date: Date) {
  if (isTodayInLondon(date)) return `Today, ${formatTime(date)}`;
  if (isYesterdayInLondon(date)) return `Yesterday, ${formatTime(date)}`;
  return formatDateTimeComma(date);
}

function IconBubble({ icon: Icon, tone }: { icon: LucideIcon; tone: "highlight" | "neutral" }) {
  const toneClass =
    tone === "highlight"
      ? "bg-[var(--color-highlight-subtle)] text-[var(--color-highlight)]"
      : "bg-[var(--color-status-neutral-bg)] text-[var(--color-ink-subtle)]";
  return (
    <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full", toneClass)}>
      <Icon className="h-4 w-4" />
    </span>
  );
}

/** Round 8 Part E's `Activity.summary` JSON shape for a CALL (see call-notes/apply.ts). `raw` marks "the pasted text already read as a prepared summary" -- shown as one block rather than structured sections. */
type CallSummaryJson = {
  whatWasDiscussed?: string;
  situationSections?: { heading: string; bullets: string[] }[];
  nextSteps?: string[];
  raw?: boolean;
  updatesCount?: number;
  tasksCount?: number;
};

function parseCallSummary(summary: string | null): CallSummaryJson | null {
  if (!summary) return null;
  const trimmed = summary.trim();
  if (!trimmed.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed && typeof parsed === "object" && ("whatWasDiscussed" in parsed || "raw" in parsed) ? (parsed as CallSummaryJson) : null;
  } catch {
    return null;
  }
}

/**
 * Round 8 Part E Timeline rendering (R8CallTimeline): a call shows a
 * 4-line-capped summary, then tag badges, then "Transcript" and "Full
 * summary". `parsed` is null for the no-AI-key "Save" path, whose summary
 * is just the user's own raw text (see call-notes/apply.ts) -- that still
 * gets the capped summary and a "Transcript" link (the Document is always
 * created, key or no key), just no badges/"Full summary" toggle, since
 * there's no three-part structure or update/task count to show.
 */
function CallActivityRow({ item, parsed, plainSummary }: { item: Extract<TimelineItem, { kind: "activity" }>; parsed: CallSummaryJson | null; plainSummary: string }) {
  const [expanded, setExpanded] = useState(false);
  const [viewingTranscript, setViewingTranscript] = useState(false);

  // Round 8 fixes (R8CallReviewLong): the card always shows "What was
  // discussed" alone -- "Full summary" is what expands into the bulleted
  // sections and next steps, not a concatenation of all three.
  const plainText = !parsed ? plainSummary : parsed.whatWasDiscussed ?? "";
  const situationSections = parsed?.situationSections ?? [];
  const nextSteps = parsed?.nextSteps ?? [];
  // Pack C review round 3 (item G): a structured summary whose own text is
  // really just the transcript copied in (speaker labels, timestamps, or a
  // wall of text with no next steps) is just as broken as an empty one --
  // never shown as if it were a real summary.
  const summaryLooksBroken = Boolean(parsed && !parsed.raw && looksLikeRawTranscriptDump(plainText, nextSteps));

  return (
    <>
      {expanded && parsed && !parsed.raw ? (
        <div className="flex flex-col gap-2.5 text-[13.5px] leading-[21px] text-[var(--color-ink-muted)]">
          {parsed.whatWasDiscussed && !summaryLooksBroken ? (
            <div>
              <p className="m-0 text-[12px] font-medium uppercase tracking-wide text-[var(--color-ink-subtle)]">What was discussed</p>
              <p className="m-0 mt-0.5">{parsed.whatWasDiscussed}</p>
            </div>
          ) : summaryLooksBroken ? (
            <p className="m-0 text-[var(--color-warn)]">Summary could not be written.</p>
          ) : null}
          {situationSections.map((s) => (
            <div key={s.heading}>
              <p className="m-0 text-[12px] font-medium uppercase tracking-wide text-[var(--color-ink-subtle)]">{s.heading}</p>
              <ul className="m-0 mt-0.5 list-disc pl-4">
                {s.bullets.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          ))}
          {nextSteps.length > 0 ? (
            <div>
              <p className="m-0 text-[12px] font-medium uppercase tracking-wide text-[var(--color-ink-subtle)]">Next steps</p>
              <ul className="m-0 mt-0.5 list-disc pl-4">
                {nextSteps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : plainText.trim() && !summaryLooksBroken ? (
        // Round 11 Pack C (C3): timeline text never cuts off, whatever its length.
        <p className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-[21px] text-[var(--color-ink-muted)]">{plainText}</p>
      ) : (
        // Pack C review round 2 (item A) / round 3 (item G): a structured summary that's empty, or that's really
        // just the transcript copied in, means the AI write-up failed -- never show it as if it were a real summary.
        <p className="mt-0.5 text-[13.5px] leading-[21px] text-[var(--color-warn)]">Summary could not be written.</p>
      )}

      <div className="mt-1.5 flex flex-wrap items-center gap-3">
        {parsed?.updatesCount ? (
          <span className="rounded-tag bg-[var(--color-status-neutral-bg)] px-2 py-[2px] text-[11.5px] font-medium text-[var(--color-status-neutral-ink)]">{parsed.updatesCount} details updated</span>
        ) : null}
        {parsed?.tasksCount ? (
          <span className="rounded-tag bg-[var(--color-status-neutral-bg)] px-2 py-[2px] text-[11.5px] font-medium text-[var(--color-status-neutral-ink)]">{parsed.tasksCount} tasks</span>
        ) : null}
        {item.transcriptDocumentId ? (
          <button type="button" onClick={() => setViewingTranscript(true)} className="flex items-center gap-1 text-[12.5px] text-[var(--color-ai-icon)] underline-offset-2 hover:underline">
            <FileText className="h-3 w-3" /> Transcript
          </button>
        ) : null}
        {parsed && !parsed.raw ? (
          <button type="button" onClick={() => setExpanded((v) => !v)} className="text-[12.5px] text-[var(--color-ai-icon)] underline-offset-2 hover:underline">
            {expanded ? "Hide full summary" : "Full summary"}
          </button>
        ) : null}
      </div>

      {item.transcriptDocumentId ? (
        <CvFullscreenPreviewDialog
          doc={{ id: item.transcriptDocumentId, filename: "Transcript", mimeType: "text/plain" }}
          open={viewingTranscript}
          onOpenChange={setViewingTranscript}
        />
      ) : null}
    </>
  );
}

function TimelineRow({ item }: { item: TimelineItem }) {
  const pathname = usePathname();
  if (item.kind === "activity") {
    const Icon = ACTIVITY_ICONS[item.activityType] ?? ActivityIcon;
    const callSummary = item.activityType === "CALL" ? parseCallSummary(item.summary) : null;
    return (
      <div className="flex gap-3">
        <IconBubble icon={Icon} tone="highlight" />
        <div className="min-w-0 flex-1 pb-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="flex items-center gap-1.5 text-sm font-medium text-[var(--color-ink)]">
              {item.subject || label(item.activityType)}
              {item.activityType === "EMAIL" && (item.private || item.canTogglePrivacy) ? (
                item.canTogglePrivacy ? <ActivityPrivacyToggle activityId={item.id} isPrivate={item.private} /> : <Lock className="h-3 w-3 text-[var(--color-ink-subtle)]" />
              ) : null}
            </p>
            <span className="flex shrink-0 items-center gap-1 text-xs text-[var(--color-ink-subtle)]">
              {friendlyDate(item.date)}
              {MENU_ACTIVITY_TYPES.has(item.activityType) ? (
                <TimelineItemMenu
                  activityId={item.id}
                  activityType={item.activityType}
                  subject={item.subject}
                  summary={item.summary}
                  date={item.date}
                  hasStructuredSummary={callSummary !== null && !callSummary.raw}
                  canEdit={item.canEdit}
                  canDelete={item.canDelete}
                />
              ) : null}
            </span>
          </div>
          {item.activityType === "CALL" && item.summary ? (
            <CallActivityRow item={item} parsed={callSummary} plainSummary={item.summary} />
          ) : (
            <>
              {item.summary ? <p className="mt-0.5 whitespace-pre-wrap text-[13.5px] leading-[21px] text-[var(--color-ink-muted)]">{item.summary}</p> : null}
              {/* Round 11 Pack C2 E6: a sent/synced email switches to the Emails tab with its thread open, instead of leaving Atlas for a Gmail search -- a hand-logged email (no emailThreadKey) has no thread to open. */}
              {item.activityType === "EMAIL" && item.emailThreadKey ? (
                <Link
                  href={`${pathname}?tab=emails&thread=${encodeURIComponent(item.emailThreadKey)}#thread-${encodeURIComponent(item.emailThreadKey)}`}
                  className="mt-1.5 inline-block text-[12.5px] text-[var(--color-ai-icon)] underline-offset-2 hover:underline"
                >
                  Open email
                </Link>
              ) : null}
            </>
          )}
          <p className="mt-0.5 text-xs text-[var(--color-ink-subtle)]">
            {label(item.activityType)} · {item.actorName}
            {item.outcome ? ` · ${label(item.outcome)}` : ""}
          </p>
        </div>
      </div>
    );
  }

  if (item.kind === "task") {
    return (
      <div className="flex gap-3">
        <IconBubble icon={item.completed ? CheckCircle2 : Circle} tone="neutral" />
        <div className="min-w-0 flex-1 pb-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-[var(--color-ink)]">{item.title}</p>
            <span className="flex shrink-0 items-center gap-1 text-xs text-[var(--color-ink-subtle)]">
              {friendlyDate(item.date)}
              {item.canDelete ? <TaskTimelineMenu taskId={item.id} taskTitle={item.title} /> : null}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-ink-subtle)]">
            {item.completed ? "Completed" : "Cancelled"} · {item.assigneeName}
          </p>
        </div>
      </div>
    );
  }

  if (item.kind === "file") {
    return (
      <div className="flex gap-3">
        <IconBubble icon={Paperclip} tone="neutral" />
        <div className="min-w-0 flex-1 pb-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-[var(--color-ink)]">{item.displayName}</p>
            <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">{friendlyDate(item.date)}</span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--color-ink-subtle)]">File · {label(item.category)}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <IconBubble icon={Clock} tone="neutral" />
      <div className="min-w-0 flex-1 pb-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-[var(--color-ink)]">
            {item.fromLabel ? `${item.fromLabel} → ${item.toLabel}` : `Set to ${item.toLabel}`}
          </p>
          <span className="shrink-0 text-xs text-[var(--color-ink-subtle)]">{friendlyDate(item.date)}</span>
        </div>
        <p className="mt-0.5 text-xs text-[var(--color-ink-subtle)]">
          Stage changed · {item.actorName}
          {item.context ? ` · ${item.context}` : ""}
        </p>
      </div>
    </div>
  );
}

const PAGE_SIZE = 20;

/** Round 11 Pack C (C3): 20px padding above and below each item, a 1px divider between items, everything shown in full; "Show more" appears after 20 items. */
export function Timeline({ items, emptyLabel }: { items: TimelineItem[]; emptyLabel: string }) {
  const [shown, setShown] = useState(PAGE_SIZE);
  if (items.length === 0) {
    return <p className="text-sm text-[var(--color-ink-subtle)]">{emptyLabel}</p>;
  }
  const visible = items.slice(0, shown);
  return (
    <div className="flex flex-col">
      {visible.map((item, i) => (
        <div key={`${item.kind}-${item.id}`} className={cn("py-5", i > 0 && "border-t border-[var(--color-line)]")}>
          <TimelineRow item={item} />
        </div>
      ))}
      {items.length > shown ? (
        <button
          type="button"
          onClick={() => setShown((v) => v + PAGE_SIZE)}
          className="self-start border-t border-[var(--color-line)] pt-3.5 text-[13px] text-[var(--color-ink2)] hover:text-[var(--color-ink)]"
        >
          Show more
        </button>
      ) : null}
    </div>
  );
}
