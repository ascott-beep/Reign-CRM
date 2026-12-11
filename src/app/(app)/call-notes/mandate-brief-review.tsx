"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { MoneyInput } from "@/components/ui/money-input";
import { DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CURRENCIES, COUNTRIES } from "@/lib/iso";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { useToast } from "@/components/shell/toast-provider";
import { saveMandateBriefReviewAction, type MandateCriterionInput } from "./call-review-actions";
import type { ReadCallNotesResult } from "./actions";
import type { CriterionPriority } from "@prisma/client";
import { TranscriptViewDialog } from "./transcript-view-dialog";

const WORK_ARRANGEMENTS = ["ON_SITE", "HYBRID", "REMOTE", "FLEXIBLE"];
const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));
const PRIORITIES: CriterionPriority[] = ["ESSENTIAL", "IMPORTANT", "USEFUL"];

type BriefRowKey = "roleSummary" | "businessContext" | "requiredExperience" | "preferredExperience" | "baseSalary" | "bonusEquity" | "reportsTo" | "location";
const BRIEF_ROW_ORDER: BriefRowKey[] = ["roleSummary", "businessContext", "requiredExperience", "preferredExperience", "baseSalary", "bonusEquity", "reportsTo", "location"];
const BRIEF_ROW_LABELS: Record<BriefRowKey, string> = {
  roleSummary: "Role summary",
  businessContext: "Business context",
  requiredExperience: "Must haves",
  preferredExperience: "Nice to have",
  baseSalary: "Base salary",
  bonusEquity: "Bonus and equity",
  reportsTo: "Reports to",
  location: "Location",
};

type CriterionRow = { key: string; id?: string; title: string; description: string; priority: CriterionPriority };

function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

function hasBriefRow(key: BriefRowKey, brief: ReadCallNotesResult["mandateBrief"]): boolean {
  if (!brief) return false;
  switch (key) {
    case "roleSummary":
      return Boolean(brief.roleSummary);
    case "businessContext":
      return Boolean(brief.businessContext);
    case "requiredExperience":
      return Boolean(brief.requiredExperience);
    case "preferredExperience":
      return Boolean(brief.preferredExperience);
    case "baseSalary":
      return brief.minBaseAmount != null || brief.maxBaseAmount != null;
    case "bonusEquity":
      return Boolean(brief.bonusInformation || brief.equityInformation);
    case "reportsTo":
      return Boolean(brief.reportsTo);
    case "location":
      return Boolean(brief.city || brief.countryCode || brief.workArrangement);
  }
}

/**
 * Round 11 Pack C (C8): the mandate-dedicated "Review call" body --
 * R11ClientBriefReview.png's "The brief" and "Assessment criteria" sections,
 * each row with its own checkbox and Edit-in-place, shown instead of the
 * generic ReviewStep (which keeps rendering for every other call kind).
 */
export function MandateBriefReview({
  review,
  mandateId,
  onBackToTranscript,
  onCancel,
  onSaved,
}: {
  review: ReadCallNotesResult;
  mandateId: string;
  onBackToTranscript: () => void;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { showToast } = useToast();
  const brief = review.mandateBrief ?? {};
  const presentRows = BRIEF_ROW_ORDER.filter((k) => hasBriefRow(k, review.mandateBrief));

  // Round 11 Pack C review (item 6): the call summary itself can now be
  // corrected before saving, the same "Edit" toggle the candidate review
  // already has -- it used to be read-only here.
  const [editingSummary, setEditingSummary] = useState(false);
  const [whatWasDiscussed, setWhatWasDiscussed] = useState(review.summary.whatWasDiscussed);
  const [nextStepsText, setNextStepsText] = useState(review.summary.nextSteps.join("\n"));

  const [editingBrief, setEditingBrief] = useState(false);
  const [checkedRows, setCheckedRows] = useState<Record<BriefRowKey, boolean>>(() => Object.fromEntries(BRIEF_ROW_ORDER.map((k) => [k, true])) as Record<BriefRowKey, boolean>);
  const [roleSummary, setRoleSummary] = useState(brief.roleSummary ?? "");
  const [businessContext, setBusinessContext] = useState(brief.businessContext ?? "");
  const [requiredExperience, setRequiredExperience] = useState(brief.requiredExperience ?? "");
  const [preferredExperience, setPreferredExperience] = useState(brief.preferredExperience ?? "");
  const [minBaseAmount, setMinBaseAmount] = useState(brief.minBaseAmount != null ? String(brief.minBaseAmount) : "");
  const [maxBaseAmount, setMaxBaseAmount] = useState(brief.maxBaseAmount != null ? String(brief.maxBaseAmount) : "");
  const [baseCurrency, setBaseCurrency] = useState(brief.baseCurrency ?? "GBP");
  const [bonusInformation, setBonusInformation] = useState(brief.bonusInformation ?? "");
  const [equityInformation, setEquityInformation] = useState(brief.equityInformation ?? "");
  const [reportsTo, setReportsTo] = useState(brief.reportsTo ?? "");
  const [city, setCity] = useState(brief.city ?? "");
  const [countryCode, setCountryCode] = useState(brief.countryCode ?? "");
  const [workArrangement, setWorkArrangement] = useState(brief.workArrangement ?? "");

  const [editingCriteria, setEditingCriteria] = useState(false);
  const [criteria, setCriteria] = useState<CriterionRow[]>(() => {
    const fromExisting: CriterionRow[] = (review.existingMandateCriteria ?? []).map((c) => ({ key: c.id, id: c.id, title: c.title, description: c.description, priority: c.priority }));
    const existingTitles = new Set(fromExisting.map((c) => c.title.trim().toLowerCase()));
    const fromAi: CriterionRow[] = (review.mandateCriteria ?? [])
      .filter((c) => !existingTitles.has(c.title.trim().toLowerCase()))
      .map((c, i) => ({ key: `new-${i}`, title: c.title, description: c.description, priority: c.priority }));
    return [...fromExisting, ...fromAi];
  });
  const [checkedCriteria, setCheckedCriteria] = useState<Record<string, boolean>>(() => Object.fromEntries(criteria.map((c) => [c.key, true])));

  const [viewTranscript, setViewTranscript] = useState(false);
  const [pending, setPending] = useState(false);

  function updateCriterion(key: string, patch: Partial<CriterionRow>) {
    setCriteria((prev) => prev.map((c) => (c.key === key ? { ...c, ...patch } : c)));
  }

  function addCriterion() {
    const key = `new-${Date.now()}`;
    setCriteria((prev) => [...prev, { key, title: "", description: "", priority: "IMPORTANT" }]);
    setCheckedCriteria((prev) => ({ ...prev, [key]: true }));
    setEditingCriteria(true);
  }

  async function handleSave() {
    setPending(true);
    try {
      const briefPayload: Record<string, unknown> = {};
      if (checkedRows.roleSummary && roleSummary.trim()) briefPayload.roleSummary = roleSummary.trim();
      if (checkedRows.businessContext && businessContext.trim()) briefPayload.businessContext = businessContext.trim();
      if (checkedRows.requiredExperience && requiredExperience.trim()) briefPayload.requiredExperience = requiredExperience.trim();
      if (checkedRows.preferredExperience && preferredExperience.trim()) briefPayload.preferredExperience = preferredExperience.trim();
      if (checkedRows.baseSalary) {
        if (minBaseAmount) briefPayload.minBaseAmount = Number(minBaseAmount);
        if (maxBaseAmount) briefPayload.maxBaseAmount = Number(maxBaseAmount);
        if (minBaseAmount || maxBaseAmount) briefPayload.baseCurrency = baseCurrency;
      }
      if (checkedRows.bonusEquity) {
        if (bonusInformation.trim()) briefPayload.bonusInformation = bonusInformation.trim();
        if (equityInformation.trim()) briefPayload.equityInformation = equityInformation.trim();
      }
      if (checkedRows.reportsTo && reportsTo.trim()) briefPayload.reportsTo = reportsTo.trim();
      if (checkedRows.location) {
        if (city.trim()) briefPayload.city = city.trim();
        if (countryCode) briefPayload.countryCode = countryCode;
        if (workArrangement) briefPayload.workArrangement = workArrangement;
      }

      const tickedCriteria: MandateCriterionInput[] = criteria
        .filter((c) => checkedCriteria[c.key] && c.title.trim())
        .map((c) => ({ id: c.id, title: c.title.trim(), description: c.description.trim(), priority: c.priority }));

      await saveMandateBriefReviewAction({
        draftId: review.draftId,
        mandateId,
        summary: {
          whatWasDiscussed,
          situationSections: review.summary.situationSections,
          nextSteps: nextStepsText.split("\n").map((l) => l.trim()).filter(Boolean),
        },
        brief: briefPayload,
        criteria: tickedCriteria,
      });
      showToast({ kind: "success", title: "Call saved to mandate" });
      onSaved();
    } catch {
      showToast({ kind: "error", title: "Couldn't save the call. Try again.", actionLabel: "Retry", onAction: handleSave });
    } finally {
      setPending(false);
    }
  }

  function briefRowValueDisplay(key: BriefRowKey): React.ReactNode {
    switch (key) {
      case "roleSummary":
        return roleSummary;
      case "businessContext":
        return businessContext;
      case "requiredExperience":
        return (
          <ul className="m-0 list-disc pl-5">
            {requiredExperience
              .split("\n")
              .filter((l) => l.trim())
              .map((l, i) => (
                <li key={i}>{l}</li>
              ))}
          </ul>
        );
      case "preferredExperience":
        return (
          <ul className="m-0 list-disc pl-5">
            {preferredExperience
              .split("\n")
              .filter((l) => l.trim())
              .map((l, i) => (
                <li key={i}>{l}</li>
              ))}
          </ul>
        );
      case "baseSalary": {
        const min = minBaseAmount ? Number(minBaseAmount) : null;
        const max = maxBaseAmount ? Number(maxBaseAmount) : null;
        if (min != null && max != null && min !== max) return `${formatMoney(min, baseCurrency)} to ${formatMoney(max, baseCurrency)}`;
        return formatMoney(min ?? max ?? 0, baseCurrency);
      }
      case "bonusEquity":
        return [bonusInformation, equityInformation].filter(Boolean).join(", ");
      case "reportsTo":
        return reportsTo;
      case "location":
        return [city, countryCode ? countryName(countryCode) : null, workArrangement ? label(workArrangement) : null].filter(Boolean).join(", ");
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Review call</DialogTitle>
      </DialogHeader>
      <p className="text-[13.5px] text-[var(--color-ink2)]">
        With <span className="font-medium text-[var(--color-ink)]">{review.withNames}</span> · {review.dateTimeLabel}
        {review.roleAtOrgLabel ? ` · ${review.roleAtOrgLabel}` : ""}
      </p>

      <div className="mt-2 flex items-center justify-between">
        <h3 className="m-0 text-[15px] font-semibold">Call summary</h3>
        <div className="flex items-center gap-4">
          {review.transcriptText ? (
            <button type="button" onClick={() => setViewTranscript(true)} className="text-[13px] text-[var(--color-accent)] underline-offset-2 hover:underline">
              Transcript
            </button>
          ) : null}
          <button type="button" onClick={() => setEditingSummary((v) => !v)} className="text-[13px] text-[var(--color-ink2)]">
            {editingSummary ? "Done" : "Edit"}
          </button>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-6">
        <div>
          <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">What was discussed</p>
          {editingSummary ? (
            <Textarea rows={5} value={whatWasDiscussed} onChange={(e) => setWhatWasDiscussed(e.target.value)} className="mt-1" />
          ) : whatWasDiscussed.trim() ? (
            <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink)]">{whatWasDiscussed}</p>
          ) : (
            <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-warn)]">
              Summary could not be written.{" "}
              <button type="button" onClick={onBackToTranscript} className="underline-offset-2 hover:underline">
                Try again
              </button>
            </p>
          )}
        </div>
        <div>
          <p className="m-0 text-[12.5px] font-medium text-[var(--color-ink-subtle)]">Next steps</p>
          {editingSummary ? (
            <Textarea rows={5} placeholder="One step per line" value={nextStepsText} onChange={(e) => setNextStepsText(e.target.value)} className="mt-1" />
          ) : (
            <ul className="m-0 mt-1 list-disc pl-5 text-[13.5px] leading-[22px] text-[var(--color-ink)]">
              {nextStepsText.split("\n").map((l) => l.trim()).filter(Boolean).map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {presentRows.length > 0 ? (
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <h3 className="m-0 text-[15px] font-semibold">The brief</h3>
            <button type="button" onClick={() => setEditingBrief((v) => !v)} className="text-[13px] text-[var(--color-ink2)]">
              {editingBrief ? "Done" : "Edit"}
            </button>
          </div>
          <div className="mt-2 flex flex-col">
            {presentRows.map((key, i) => (
              <div key={key} className={`flex items-start gap-4 py-3 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}>
                <Checkbox checked={checkedRows[key]} onCheckedChange={(v) => setCheckedRows((p) => ({ ...p, [key]: v === true }))} className="mt-1" />
                <span className="w-[170px] shrink-0 text-[13.5px] text-[var(--color-ink-subtle)]">{BRIEF_ROW_LABELS[key]}</span>
                <div className="min-w-0 flex-1 text-[13.5px] leading-[22px] text-[var(--color-ink)]">
                  {editingBrief ? (
                    key === "roleSummary" ? (
                      <Textarea rows={2} value={roleSummary} onChange={(e) => setRoleSummary(e.target.value)} />
                    ) : key === "businessContext" ? (
                      <Textarea rows={2} value={businessContext} onChange={(e) => setBusinessContext(e.target.value)} />
                    ) : key === "requiredExperience" ? (
                      <Textarea rows={3} placeholder="One bullet per line" value={requiredExperience} onChange={(e) => setRequiredExperience(e.target.value)} />
                    ) : key === "preferredExperience" ? (
                      <Textarea rows={3} placeholder="One bullet per line" value={preferredExperience} onChange={(e) => setPreferredExperience(e.target.value)} />
                    ) : key === "baseSalary" ? (
                      <div className="flex gap-2">
                        <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                          <SelectTrigger className="w-24 shrink-0" aria-label="Currency">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {CURRENCIES.map((c) => (
                              <SelectItem key={c.code} value={c.code}>
                                {c.code}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <MoneyInput name="minBaseAmount" currency={baseCurrency} defaultValue={minBaseAmount} onValueChange={setMinBaseAmount} placeholder="From" className="flex-1" />
                        <MoneyInput name="maxBaseAmount" currency={baseCurrency} defaultValue={maxBaseAmount} onValueChange={setMaxBaseAmount} placeholder="To" className="flex-1" />
                      </div>
                    ) : key === "bonusEquity" ? (
                      <div className="flex gap-2">
                        <Input placeholder="Bonus" value={bonusInformation} onChange={(e) => setBonusInformation(e.target.value)} className="flex-1" />
                        <Input placeholder="Equity" value={equityInformation} onChange={(e) => setEquityInformation(e.target.value)} className="flex-1" />
                      </div>
                    ) : key === "reportsTo" ? (
                      <Input value={reportsTo} onChange={(e) => setReportsTo(e.target.value)} />
                    ) : (
                      <div className="flex gap-2">
                        <Input placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} className="flex-1" />
                        <SearchableSelect options={COUNTRY_OPTIONS} value={countryCode} onChange={setCountryCode} placeholder="Country" />
                        <Select value={workArrangement} onValueChange={setWorkArrangement}>
                          <SelectTrigger className="w-32 shrink-0" aria-label="Work arrangement">
                            <SelectValue placeholder="Office pattern" />
                          </SelectTrigger>
                          <SelectContent>
                            {WORK_ARRANGEMENTS.map((w) => (
                              <SelectItem key={w} value={w}>
                                {label(w)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )
                  ) : (
                    briefRowValueDisplay(key)
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="mt-5">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-[15px] font-semibold">Assessment criteria</h3>
          <button type="button" onClick={() => setEditingCriteria((v) => !v)} className="text-[13px] text-[var(--color-ink2)]">
            {editingCriteria ? "Done" : "Edit"}
          </button>
        </div>
        <div className="mt-2 flex flex-col">
          {criteria.map((c, i) => (
            <div key={c.key} className={`flex items-start gap-3 py-3 ${i > 0 ? "border-t border-[var(--color-line)]" : ""}`}>
              <Checkbox checked={Boolean(checkedCriteria[c.key])} onCheckedChange={(v) => setCheckedCriteria((p) => ({ ...p, [c.key]: v === true }))} className="mt-1" />
              <div className="min-w-0 flex-1">
                {editingCriteria ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <Input value={c.title} onChange={(e) => updateCriterion(c.key, { title: e.target.value })} placeholder="Title" className="flex-1" />
                      <Select value={c.priority} onValueChange={(v) => updateCriterion(c.key, { priority: v as CriterionPriority })}>
                        <SelectTrigger className="w-32 shrink-0">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {PRIORITIES.map((p) => (
                            <SelectItem key={p} value={p}>
                              {label(p)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Textarea rows={3} value={c.description} onChange={(e) => updateCriterion(c.key, { description: e.target.value })} placeholder="What good looks like" />
                  </div>
                ) : (
                  <>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="m-0 text-[14px] font-medium text-[var(--color-ink)]">{c.title}</p>
                      <span className="shrink-0 text-[13px] text-[var(--color-ink-subtle)]">{label(c.priority)}</span>
                    </div>
                    {c.description ? <p className="m-0 mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink-muted)]">{c.description}</p> : null}
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={addCriterion} className="mt-2 text-[13.5px] text-[var(--color-accent)] underline-offset-2 hover:underline">
          + Add a criterion
        </button>
      </div>

      <DialogFooter className="items-center sm:justify-between">
        <button type="button" onClick={onBackToTranscript} className="text-[13.5px] text-[var(--color-ink2)] underline-offset-2 hover:underline">
          Back to transcript
        </button>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={pending}>
            {pending ? "Saving…" : "Save to mandate"}
          </Button>
        </div>
      </DialogFooter>

      <TranscriptViewDialog open={viewTranscript} onOpenChange={setViewTranscript} title={`Call with ${review.recordLabel}`} text={review.transcriptText} />
    </>
  );
}
