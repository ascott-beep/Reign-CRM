"use client";

import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/shell/toast-provider";

export type StageBarStep = { key: string; label: string };

/**
 * Round 11 Pack C (C4): one shared numbered-step stage bar for both the
 * opportunity and mandate record pages, replacing stage-progress-bar.tsx,
 * interactive-stage-bar.tsx and mandates/stage-bar.tsx (all three removed).
 * Colours are the one deliberate exception to "no colour" in this pack
 * (approved 11 Dec) and stay the same literal hex in dark mode; only the
 * "white" circle fill swaps to the card background colour, so it reads
 * against a dark card instead of showing a stray white disc.
 */
function StageBarRow({
  steps,
  currentIndex,
  onStepClick,
}: {
  steps: StageBarStep[];
  /** steps.length means every step is complete (a filled mandate shows all seven ticked). */
  currentIndex: number;
  onStepClick?: (key: string, index: number) => void;
}) {
  return (
    <ol className="grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
      {steps.map((s, i) => {
        const done = i < currentIndex;
        const current = i === currentIndex;
        const clickable = Boolean(onStepClick) && !current;
        const circle = (
          <span
            className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12.5px] font-medium"
            style={
              done
                ? { backgroundColor: "#b8d3ea", color: "#1d4f7d" }
                : current
                  ? { backgroundColor: "var(--color-card)", border: "2px solid #4f86b8", color: "#4f86b8", boxShadow: "0 0 0 4px #e6eff8" }
                  : { backgroundColor: "var(--color-card)", border: "1.5px solid #d5dce4", color: "#8796a8" }
            }
          >
            {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : i + 1}
          </span>
        );
        return (
          <li key={s.key} className="relative flex min-w-0 flex-col items-center">
            {i > 0 ? (
              <span
                aria-hidden
                className="absolute right-1/2 top-3.5 h-0.5 w-full -translate-y-1/2"
                style={{ backgroundColor: i <= currentIndex ? "#b8d3ea" : "#e3e8ee" }}
              />
            ) : null}
            {clickable ? (
              <button type="button" onClick={() => onStepClick!(s.key, i)} aria-label={`Move to ${s.label}`} className="relative z-10 flex flex-col items-center hover:opacity-80">
                {circle}
              </button>
            ) : (
              <span className="relative z-10 flex flex-col items-center" aria-current={current ? "step" : undefined}>
                {circle}
              </span>
            )}
            <span
              className="mt-2.5 max-w-[88px] text-center text-[12.5px] leading-[15px]"
              style={current ? { color: "var(--color-ink)", fontWeight: 500 } : done ? { color: "var(--color-ink)" } : { color: "#8796a8" }}
            >
              {s.label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** Not clickable: used on the mandate record, where the stage is worked out from the candidates. */
export function StageBar({ steps, currentIndex, action }: { steps: StageBarStep[]; currentIndex: number; action?: React.ReactNode }) {
  return (
    <section className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-4 pb-[18px] pt-5">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <StageBarRow steps={steps} currentIndex={currentIndex} />
        </div>
        {action ? <div className="shrink-0 pt-1.5">{action}</div> : null}
      </div>
    </section>
  );
}

/**
 * Clickable: used on the opportunity record. Clicking a step moves the
 * opportunity to that stage (with a confirm dialog, same as the previous
 * InteractiveStageBar), and `action` renders the Convert to mandate(s)
 * button on the right, same row, inside the card.
 */
export function InteractiveStageBar({
  steps,
  currentIndex,
  onChangeStage,
  recordName,
  action,
}: {
  steps: StageBarStep[];
  currentIndex: number;
  onChangeStage: (key: string, note?: string) => Promise<unknown>;
  /** e.g. "Chief Financial Officer · Vantage Logistics Group" — shown under the dialog title. */
  recordName: string;
  action?: React.ReactNode;
}) {
  const [pendingStep, setPendingStep] = useState<StageBarStep | null>(null);
  const [note, setNote] = useState("");
  const [isPending, startTransition] = useTransition();
  const { showToast } = useToast();
  const fromStep = steps[currentIndex];

  return (
    <section className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-4 pb-[18px] pt-5">
      <div className="flex items-start gap-4">
        <div className="flex-1">
          <StageBarRow
            steps={steps}
            currentIndex={currentIndex}
            onStepClick={(key, index) => {
              const step = steps[index];
              if (step) setPendingStep(step);
            }}
          />
        </div>
        {action ? <div className="shrink-0 pt-1.5">{action}</div> : null}
      </div>
      <ConfirmDialog
        open={pendingStep !== null}
        title={`Move to ${pendingStep?.label}?`}
        description={recordName}
        confirmLabel={`Move to ${pendingStep?.label}`}
        pending={isPending}
        onCancel={() => {
          setPendingStep(null);
          setNote("");
        }}
        onConfirm={() => {
          if (!pendingStep) return;
          const toLabel = pendingStep.label;
          const noteToLog = note.trim() || undefined;
          startTransition(async () => {
            await onChangeStage(pendingStep.key, noteToLog);
            setPendingStep(null);
            setNote("");
            showToast({
              kind: "undo",
              title: `Moved to ${toLabel}`,
              actionLabel: fromStep ? "Undo" : undefined,
              onAction: fromStep ? () => onChangeStage(fromStep.key) : undefined,
            });
          });
        }}
      >
        {pendingStep ? (
          <div className={cn("flex flex-col gap-3.5 py-1")}>
            <div className="flex items-center gap-2">
              <Badge>{fromStep?.label}</Badge>
              <span className="text-[var(--color-muted)]">→</span>
              <Badge>{pendingStep.label}</Badge>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="stage-change-note">Note (optional)</Label>
              <Textarea id="stage-change-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
              <p className="text-xs text-[var(--color-ink-subtle)]">Logged in History with the stage change.</p>
            </div>
          </div>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
