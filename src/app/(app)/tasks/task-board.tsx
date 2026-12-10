"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/shell/toast-provider";
import { completeTaskAction, reopenTaskAction, type CompletedTaskSummary } from "./actions";
import { addSuggestedTaskAction } from "./suggested-task-actions";
import { TaskRow } from "./task-row";
import type { TaskWithLinks } from "./page";
import type { Suggestion } from "./suggestions";

type Group = { key: string; label: string; tasks: TaskWithLinks[]; alwaysShow: boolean };
type FadeEntry = { groupKey: string; task: TaskWithLinks; removed: boolean };

function nextStepHref(summary: CompletedTaskSummary): string {
  const params = new URLSearchParams();
  if (summary.mandateId) params.set("mandateId", summary.mandateId);
  if (summary.opportunityId) params.set("opportunityId", summary.opportunityId);
  if (summary.candidateProcessId) params.set("candidateProcessId", summary.candidateProcessId);
  if (summary.personId) params.set("personId", summary.personId);
  if (summary.intelligenceItemId) params.set("intelligenceItemId", summary.intelligenceItemId);
  const qs = params.toString();
  return qs ? `/tasks/new?${qs}` : "/tasks/new";
}

export function TaskBoard({
  groups,
  doneTasks,
  suggestions,
  view,
  users,
}: {
  groups: Group[];
  doneTasks: TaskWithLinks[];
  suggestions: Suggestion[];
  view: "mine" | "team";
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [, startTransition] = useTransition();
  const [fading, setFading] = useState<Map<string, FadeEntry>>(new Map());
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [addedSuggestionIds, setAddedSuggestionIds] = useState<Set<string>>(new Set());
  const [timers] = useState(() => new Map<string, ReturnType<typeof setTimeout>>());

  function markDone(groupKey: string, task: TaskWithLinks) {
    setFading((prev) => new Map(prev).set(task.id, { groupKey, task, removed: false }));
    startTransition(async () => {
      const summary = await completeTaskAction(task.id);
      router.refresh();
      showToast({
        kind: "undo",
        title: "Done",
        actionLabel: "Undo",
        onAction: () => {
          const timer = timers.get(task.id);
          if (timer) clearTimeout(timer);
          setFading((prev) => {
            const next = new Map(prev);
            next.delete(task.id);
            return next;
          });
          reopenTaskAction(task.id).then(() => router.refresh());
        },
        secondaryActionLabel: "Add next step",
        onSecondaryAction: () => router.push(nextStepHref(summary)),
      });
    });
    const timer = setTimeout(() => {
      setFading((prev) => {
        const entry = prev.get(task.id);
        if (!entry) return prev;
        const next = new Map(prev);
        next.set(task.id, { ...entry, removed: true });
        return next;
      });
    }, 1200);
    timers.set(task.id, timer);
  }

  function reopen(task: TaskWithLinks) {
    startTransition(async () => {
      await reopenTaskAction(task.id);
      router.refresh();
    });
  }

  function visibleTasksFor(group: Group): { task: TaskWithLinks; fadingOut: boolean }[] {
    const serverIds = new Set(group.tasks.map((t) => t.id));
    const fromServer = group.tasks.map((t) => ({ task: t, fadingOut: fading.has(t.id) }));
    const lingering = [...fading.values()].filter((e) => e.groupKey === group.key && !e.removed && !serverIds.has(e.task.id)).map((e) => ({ task: e.task, fadingOut: true }));
    return [...fromServer, ...lingering];
  }

  function addSuggestion(s: Suggestion) {
    startTransition(async () => {
      if (s.kind === "FIRST_CALL" || s.kind === "CHASE_OFFER") {
        await addSuggestedTaskAction({ kind: s.kind, candidateProcessId: s.candidateProcessId, title: s.title });
      } else if (s.kind === "SET_NEXT_STEPS") {
        await addSuggestedTaskAction({ kind: "SET_NEXT_STEPS", title: s.title });
      } else {
        const dueDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
        await addSuggestedTaskAction({ kind: "GUARANTEE_CHECKIN", placementId: s.placementId, title: s.title, dueDate });
      }
      setAddedSuggestionIds((prev) => new Set(prev).add(s.id));
      router.refresh();
    });
  }

  const visibleSuggestions = suggestions.filter((s) => !addedSuggestionIds.has(s.id));

  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const rows = visibleTasksFor(group);
        if (!group.alwaysShow && rows.length === 0) return null;
        return (
          <div key={group.key} className="overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
            <div className="flex items-baseline gap-2 py-3 pl-5">
              <h2 className="m-0 text-[15px] font-medium">{group.label}</h2>
              <span className="text-[13px] text-[var(--color-muted)]">{rows.length}</span>
            </div>
            {rows.length === 0 ? (
              <p className="border-t border-[var(--color-line)] py-6 pl-5 text-sm text-[var(--color-muted)]">Nothing due today.</p>
            ) : (
              rows.map(({ task, fadingOut }) => (
                <TaskRow
                  key={task.id}
                  t={task}
                  groupKey={group.key}
                  completed={fadingOut}
                  fadingOut={fadingOut}
                  showOwner={view === "team"}
                  users={users}
                  onToggle={(completed) => (completed ? markDone(group.key, task) : reopen(task))}
                />
              ))
            )}
          </div>
        );
      })}

      <div className="flex items-center justify-between pl-5 pr-5 text-[13px]">
        <button type="button" onClick={() => setShowSuggestions((v) => !v)} className="flex items-center gap-1 text-[var(--color-ink2)]">
          {visibleSuggestions.length} suggested task{visibleSuggestions.length === 1 ? "" : "s"}
          {showSuggestions ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        </button>
        <button type="button" onClick={() => setShowCompleted((v) => !v)} className="text-[var(--color-ink2)]">
          Show completed
        </button>
      </div>

      {showSuggestions && visibleSuggestions.length > 0 ? (
        <div className="overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
          {visibleSuggestions.map((s) => (
            <div key={s.id} className="flex items-center gap-4 border-t py-3 pl-5 pr-5 text-[13.5px] first:border-t-0 border-[var(--color-line)]">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[var(--color-ink)]">{s.title}</div>
                <div className="mt-0.5 truncate text-xs text-[var(--color-muted)]">{s.subtitle}</div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => addSuggestion(s)} className="shrink-0">
                Add
              </Button>
            </div>
          ))}
        </div>
      ) : null}

      {showCompleted ? (
        <div className="overflow-hidden rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
          <div className="flex items-baseline gap-2 py-3 pl-5">
            <h2 className="m-0 text-[15px] font-medium">Done</h2>
            <span className="text-[13px] text-[var(--color-muted)]">{doneTasks.length}</span>
          </div>
          {doneTasks.length === 0 ? (
            <p className="border-t border-[var(--color-line)] py-6 pl-5 text-sm text-[var(--color-muted)]">Nothing done yet.</p>
          ) : (
            doneTasks.map((task) => (
              <TaskRow key={task.id} t={task} groupKey="done" completed fadingOut={false} showOwner={view === "team"} users={users} onToggle={() => reopen(task)} />
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
