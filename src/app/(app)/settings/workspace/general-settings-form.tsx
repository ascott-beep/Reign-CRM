"use client";

import { useState, useTransition } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Check } from "lucide-react";
import { CURRENCIES } from "@/lib/iso";
import { updateWorkspaceAction, updateCurrencySettingsAction, updateStaleThresholdsAction, updateAskAtlasEnabledAction } from "../actions";

/**
 * Round 9 R9SettingsGeneral: every field here saves itself as you go -- no
 * Save buttons. The Workspace card is the one with a "Saved" indicator next
 * to its title (the only one the picture shows one on); the other two
 * cards autosave the same way but silently.
 */

type SaveState = "idle" | "saving" | "saved";

function SavedIndicator({ state }: { state: SaveState }) {
  if (state === "idle") return null;
  return (
    <span className="flex items-center gap-1 text-[13px] text-[var(--color-ink-subtle)]">
      {state === "saving" ? (
        "Saving…"
      ) : (
        <>
          <Check className="h-3.5 w-3.5 text-[var(--color-status-success-ink)]" /> Saved
        </>
      )}
    </span>
  );
}

export function WorkspaceCard({
  name,
  defaultCurrency,
  updateRatesAutomatically,
  timeZoneLabel,
}: {
  name: string;
  defaultCurrency: string;
  /** Passed straight back on every currency save below so it isn't reset -- this card edits defaultCurrency only, but updateCurrencySettingsAction (shared with the Currencies page's own toggle) treats a missing value as false. */
  updateRatesAutomatically: boolean;
  timeZoneLabel: string;
}) {
  const [companyName, setCompanyName] = useState(name);
  const [currency, setCurrency] = useState(defaultCurrency);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [, startTransition] = useTransition();

  function saveName() {
    if (!companyName.trim() || companyName === name) return;
    setSaveState("saving");
    const fd = new FormData();
    fd.set("name", companyName);
    startTransition(async () => {
      await updateWorkspaceAction(fd);
      setSaveState("saved");
    });
  }

  function saveCurrency(next: string) {
    setCurrency(next);
    setSaveState("saving");
    const fd = new FormData();
    fd.set("defaultCurrency", next);
    if (updateRatesAutomatically) fd.set("updateRatesAutomatically", "on");
    startTransition(async () => {
      await updateCurrencySettingsAction(fd);
      setSaveState("saved");
    });
  }

  return (
    <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Workspace</h3>
        <SavedIndicator state={saveState} />
      </div>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--color-line)] pb-3.5">
          <label className="text-sm text-[var(--color-ink-subtle)]">Company name</label>
          <input
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            onBlur={saveName}
            className="h-10 w-64 rounded-md border border-[var(--color-border-strong)] px-3 text-right text-sm"
          />
        </div>
        <div className="flex items-center justify-between gap-4 border-b border-[var(--color-line)] pb-3.5">
          <label className="text-sm text-[var(--color-ink-subtle)]">Currency</label>
          <Select value={currency} onValueChange={saveCurrency}>
            <SelectTrigger className="w-64">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-[var(--color-ink-subtle)]">Time zone</span>
          <span className="text-sm text-[var(--color-ink)]">{timeZoneLabel}</span>
        </div>
      </div>
    </div>
  );
}

export function StaleThresholdsCard({
  thresholds,
}: {
  thresholds: { personDays: number; priorityOrgDays: number; opportunityDays: number; candidateProcessDays: number };
}) {
  const [values, setValues] = useState(thresholds);
  const [, startTransition] = useTransition();

  function save(next: typeof values) {
    const fd = new FormData();
    fd.set("personDays", String(next.personDays));
    fd.set("priorityOrgDays", String(next.priorityOrgDays));
    fd.set("opportunityDays", String(next.opportunityDays));
    fd.set("candidateProcessDays", String(next.candidateProcessDays));
    startTransition(() => updateStaleThresholdsAction(fd));
  }

  const rows: { key: keyof typeof values; label: string }[] = [
    { key: "personDays", label: "Person with no activity" },
    { key: "priorityOrgDays", label: "Organisation with no activity" },
    { key: "opportunityDays", label: "Opportunity with no movement" },
    { key: "candidateProcessDays", label: "Candidate with no movement" },
  ];

  return (
    <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-4">
      <h3 className="mb-3 text-sm font-semibold">Flag as stale after</h3>
      <div className="flex flex-col gap-4">
        {rows.map((r, i) => (
          <div key={r.key} className={`flex items-center justify-between gap-4 ${i < rows.length - 1 ? "border-b border-[var(--color-line)] pb-3.5" : ""}`}>
            <label className="text-sm text-[var(--color-ink-subtle)]">{r.label}</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                value={values[r.key]}
                onChange={(e) => setValues((v) => ({ ...v, [r.key]: Number(e.target.value) || 1 }))}
                onBlur={() => save(values)}
                className="h-10 w-20 rounded-md border border-[var(--color-border-strong)] px-3 text-right text-sm"
              />
              <span className="text-sm text-[var(--color-ink-subtle)]">days</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function OtherCard({ keepDeletedDays, askAiEnabled }: { keepDeletedDays: number; askAiEnabled: boolean }) {
  const [enabled, setEnabled] = useState(askAiEnabled);
  const [, startTransition] = useTransition();

  function toggle(next: boolean) {
    setEnabled(next);
    const fd = new FormData();
    if (next) fd.set("askAtlasEnabled", "on");
    startTransition(() => updateAskAtlasEnabledAction(fd));
  }

  return (
    <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] p-4">
      <h3 className="mb-3 text-sm font-semibold">Other</h3>
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--color-line)] pb-3.5">
          <span className="text-sm text-[var(--color-ink-subtle)]">Keep deleted records for</span>
          <span className="text-sm text-[var(--color-ink)]">{keepDeletedDays} days</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-sm text-[var(--color-ink-subtle)]">Ask AI</span>
          <Switch checked={enabled} onCheckedChange={toggle} />
        </div>
      </div>
    </div>
  );
}
