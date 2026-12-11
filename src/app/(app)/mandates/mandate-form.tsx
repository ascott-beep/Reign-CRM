"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/ui/money-input";
import { OrganisationCombobox } from "@/components/ui/organisation-combobox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { RolePicker } from "@/components/ui/role-picker";
import { FormPageHeader } from "@/components/ui/form-page-header";
import { FormSection, SectionDivider } from "@/components/ui/form-section";
import { FormErrorBanner, FieldError } from "@/components/ui/form-error-banner";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { CURRENCIES, COUNTRIES } from "@/lib/iso";
import { PRACTICES, PRACTICE_LABEL, type Practice } from "@/lib/practices";
import type { MandateFormState } from "./actions";

const PRIORITIES = ["CRITICAL", "HIGH", "NORMAL", "LOW"];
const CONFIDENTIALITIES = ["OPEN", "CONFIDENTIAL", "HIGHLY_CONFIDENTIAL"];
const SENIORITIES = ["BOARD_OR_C_SUITE", "N_MINUS_1", "DIRECTOR_OR_VP", "HEAD_OF", "SENIOR_MANAGER", "MANAGER", "INDIVIDUAL_CONTRIBUTOR", "CONSULTANT_OR_INTERIM", "OTHER"];
const EMPLOYMENT_TYPES = ["PERMANENT", "INTERIM", "FRACTIONAL", "FIXED_TERM", "CONTRACT"];
const WORK_ARRANGEMENTS = ["ON_SITE", "HYBRID", "REMOTE", "FLEXIBLE"];
const ENGAGEMENT_MODELS = ["RETAINED", "EXCLUSIVE_CONTINGENT", "CONTINGENT", "INTERIM", "OTHER"];
const FEE_TYPES = ["PERCENTAGE_OF_BASE", "PERCENTAGE_OF_TOTAL_CASH", "FIXED_FEE", "DAY_RATE_MARGIN", "OTHER"];
const MANDATE_SOURCES = ["DIRECT_CLIENT", "FUND_INTRODUCTION", "REPEAT_BUSINESS"];
const PAYMENT_TERMS_DAYS = [0, 7, 14, 30, 45, 60, 90];
const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));

function PercentInput({ id, name, defaultValue }: { id: string; name: string; defaultValue?: unknown }) {
  return (
    <div className="relative">
      <Input id={id} name={name} type="number" min={0} max={100} defaultValue={defaultValue as string | number | undefined} className="pr-7" />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[13px] text-[var(--color-muted)]">%</span>
    </div>
  );
}

/**
 * Round 11 Pack C (C11): full rebuild to the 920px form grid shared with
 * Opportunities (C2). Tags, Number of hires and the More details collapse
 * are gone -- everything is visible. Assessment criteria rows are new
 * (titles only; priority/description are filled in later, on the Overview
 * tab or from a brief call, C8).
 */
export function MandateForm({
  action,
  people,
  users,
  currentUserId,
  defaultValues,
  submitLabel = "Create mandate",
  presetOrganizationId,
  presetOrganizationName,
  presetPortfolioCompanyId,
  presetPortfolioCompanyName,
  lockedClientReason,
  cancelHref = "/mandates",
}: {
  action: (state: MandateFormState, formData: FormData) => Promise<MandateFormState>;
  people: { id: string; firstName: string; lastName: string }[];
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  defaultValues?: Record<string, unknown>;
  submitLabel?: string;
  presetOrganizationId?: string;
  presetOrganizationName?: string;
  /** The portfolio company the role sits at, when distinct from the Client -- optional. */
  presetPortfolioCompanyId?: string;
  presetPortfolioCompanyName?: string;
  /** e.g. "Set when the opportunity was won" -- when present, the Client field shows locked instead of editable. */
  lockedClientReason?: string;
  cancelHref?: string;
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const baselineRef = useRef<string | null>(null);
  const [state, formAction] = useActionState(action, {});
  const values = { ...defaultValues, ...(state.formValues ?? {}) } as Record<string, any>;
  const errors = state.errors ?? {};
  const isEdit = Boolean(defaultValues);

  const [practiceKey, setPracticeKey] = useState<string>(values.practiceAreaId ?? "");
  const [role, setRole] = useState<string>(values.title ?? "");
  const [countryCode, setCountryCode] = useState(values.countryCode ?? "");
  const [baseCurrency, setBaseCurrency] = useState(values.baseCurrency ?? "GBP");
  const [criteriaTitles, setCriteriaTitles] = useState<string[]>(Array.isArray(values.criteriaTitles) && values.criteriaTitles.length > 0 ? values.criteriaTitles : [""]);
  const [unsavedCount, setUnsavedCount] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  function snapshot(): string {
    if (!formRef.current) return "";
    const fd = new FormData(formRef.current);
    return JSON.stringify(Array.from(fd.entries()).sort());
  }

  function recomputeUnsaved() {
    if (baselineRef.current === null) return;
    const before = JSON.parse(baselineRef.current) as [string, string][];
    const after = JSON.parse(snapshot()) as [string, string][];
    const beforeSet = new Set(before.map((e) => e.join("=")));
    const afterSet = new Set(after.map((e) => e.join("=")));
    let changed = 0;
    for (const e of afterSet) if (!beforeSet.has(e)) changed++;
    for (const e of beforeSet) if (!afterSet.has(e)) changed++;
    setUnsavedCount(changed > 0 ? changed : 0);
  }

  useEffect(() => {
    // A tick after mount, so every Select/Checkbox has finished writing its own
    // hidden input before this becomes the "unsaved changes" baseline.
    const handle = setTimeout(() => {
      baselineRef.current = snapshot();
    }, 0);
    return () => clearTimeout(handle);
  }, []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && unsavedCount > 0) {
        e.preventDefault();
        setConfirmDiscard(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [unsavedCount]);

  // Round 6 Part B (R6 screen 08) — scroll to the first bad field whenever a
  // submit comes back with errors, so a save failure is never silent.
  useEffect(() => {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey && !state.message) return;
    const el = firstKey ? (document.querySelector(`[name="${firstKey}"]`) as HTMLElement | null) : null;
    (el ?? document.querySelector("[role=\"alert\"]"))?.scrollIntoView({ behavior: "smooth", block: "center" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  function onCancel() {
    if (unsavedCount > 0) setConfirmDiscard(true);
    else router.push(cancelHref);
  }

  return (
    <>
      <form ref={formRef} action={formAction} onChange={recomputeUnsaved} className="flex flex-col">
        <FormPageHeader section="Mandates" title={isEdit ? "Edit mandate" : "New mandate"} submitLabel={isEdit ? "Save changes" : submitLabel} onCancel={onCancel} maxWidthClassName="max-w-[920px]" />

        <div className="mx-auto w-full max-w-[920px]">
          <FormErrorBanner message={state.message} errorCount={Object.keys(errors).length} className="mb-5" />

          <FormSection title="Client">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hiringOrganizationId">Client</Label>
              {lockedClientReason ? (
                <>
                  <div className="flex h-10 items-center justify-between rounded-[6px] border border-[var(--color-border-strong)] bg-[var(--color-sunk)] px-3 text-sm text-[var(--color-ink-subtle)]">
                    {presetOrganizationName}
                    <Lock className="h-[14px] w-[14px] shrink-0" />
                  </div>
                  <input type="hidden" name="hiringOrganizationId" value={presetOrganizationId} />
                  <p className="text-xs text-[var(--color-ink-subtle)]">{lockedClientReason}</p>
                </>
              ) : (
                <OrganisationCombobox name="hiringOrganizationId" defaultId={values.hiringOrganizationId ?? presetOrganizationId} defaultName={presetOrganizationName} />
              )}
              <FieldError message={errors.hiringOrganizationId?.[0]} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="portfolioCompanyId">Portfolio Company</Label>
              <OrganisationCombobox name="portfolioCompanyId" defaultId={values.portfolioCompanyId ?? presetPortfolioCompanyId} defaultName={presetPortfolioCompanyName} placeholder="Optional" />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="hiringManagerPersonId">Hiring manager</Label>
              <Select name="hiringManagerPersonId" defaultValue={values.hiringManagerPersonId}>
                <SelectTrigger id="hiringManagerPersonId">
                  <SelectValue placeholder="Select person" />
                </SelectTrigger>
                <SelectContent>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.firstName} {p.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="internalTalentPersonId">HR contact</Label>
              <Select name="internalTalentPersonId" defaultValue={values.internalTalentPersonId}>
                <SelectTrigger id="internalTalentPersonId">
                  <SelectValue placeholder="Optional" />
                </SelectTrigger>
                <SelectContent>
                  {people.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.firstName} {p.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="The role">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="title">Role</Label>
              <RolePicker practices={practiceKey ? [practiceKey as Practice] : []} value={role} onChange={setRole} name="title" />
              <FieldError message={errors.title?.[0]} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="practiceAreaId">Practice</Label>
              <Select value={practiceKey} onValueChange={setPracticeKey}>
                <SelectTrigger id="practiceAreaId">
                  <SelectValue placeholder="Select practice" />
                </SelectTrigger>
                <SelectContent>
                  {PRACTICES.map((p) => (
                    <SelectItem key={p} value={p}>
                      {PRACTICE_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="practiceAreaId" value={practiceKey} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="seniority">Seniority</Label>
              <Select name="seniority" defaultValue={values.seniority}>
                <SelectTrigger id="seniority">
                  <SelectValue placeholder="Select seniority" />
                </SelectTrigger>
                <SelectContent>
                  {SENIORITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {label(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="employmentType">Employment type</Label>
              <Select name="employmentType" defaultValue={values.employmentType ?? "PERMANENT"}>
                <SelectTrigger id="employmentType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="workArrangement">Work arrangement</Label>
              <Select name="workArrangement" defaultValue={values.workArrangement}>
                <SelectTrigger id="workArrangement">
                  <SelectValue placeholder="Select" />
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
            <div className="flex gap-2.5">
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="countryCode">Location</Label>
                <SearchableSelect id="countryCode" name="countryCode" options={COUNTRY_OPTIONS} value={countryCode} onChange={setCountryCode} placeholder="Search countries" />
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                <Label htmlFor="city">City</Label>
                <Input id="city" name="city" defaultValue={values.city} />
              </div>
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="The brief">
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label htmlFor="roleSummary">Role summary</Label>
              <Textarea id="roleSummary" name="roleSummary" defaultValue={values.roleSummary} className="h-[88px]" />
            </div>
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label htmlFor="businessContext">Business context</Label>
              <Textarea id="businessContext" name="businessContext" defaultValue={values.businessContext} className="h-[88px]" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="requiredExperience">Must haves</Label>
              <Textarea id="requiredExperience" name="requiredExperience" defaultValue={values.requiredExperience} className="h-[88px]" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="preferredExperience">Nice to have</Label>
              <Textarea id="preferredExperience" name="preferredExperience" defaultValue={values.preferredExperience} className="h-[88px]" />
            </div>

            <div className="col-span-2 flex flex-col gap-1.5">
              <Label>Assessment criteria</Label>
              {criteriaTitles.map((title, i) => (
                <div key={i} className="relative">
                  <Input
                    name="criteriaTitles"
                    value={title}
                    onChange={(e) => setCriteriaTitles((prev) => prev.map((t, idx) => (idx === i ? e.target.value : t)))}
                    placeholder="e.g. Led an exit or sale process as FD or CFO"
                  />
                  {criteriaTitles.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setCriteriaTitles((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label="Remove criterion"
                      className="absolute left-full top-1/2 ml-2 flex h-6 w-6 shrink-0 -translate-y-1/2 items-center justify-center text-[var(--color-ink-subtle)] hover:text-[var(--color-ink)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              <button type="button" onClick={() => setCriteriaTitles((prev) => [...prev, ""])} className="flex w-fit items-center gap-1.5 text-[13px] text-[var(--color-ink2)]">
                <Plus className="h-3.5 w-3.5" /> Add a criterion
              </button>
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="Package">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="minBaseAmount">Base salary from</Label>
              <div className="flex gap-2">
                <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Base salary currency">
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
                <input type="hidden" name="baseCurrency" value={baseCurrency} />
                <MoneyInput id="minBaseAmount" name="minBaseAmount" currency={baseCurrency} defaultValue={values.minBaseAmount} className="flex-1" />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="maxBaseAmount">Base salary to</Label>
              <div className="flex gap-2">
                <Select value={baseCurrency} onValueChange={setBaseCurrency}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Base salary currency">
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
                <MoneyInput id="maxBaseAmount" name="maxBaseAmount" currency={baseCurrency} defaultValue={values.maxBaseAmount} className="flex-1" />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="bonusInformation">Bonus</Label>
              <Input id="bonusInformation" name="bonusInformation" defaultValue={values.bonusInformation} placeholder="Optional" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="equityInformation">Equity</Label>
              <Input id="equityInformation" name="equityInformation" defaultValue={values.equityInformation} placeholder="Optional" />
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="Terms and fee">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="engagementModel">Engagement model</Label>
              <Select name="engagementModel" defaultValue={values.engagementModel ?? "RETAINED"}>
                <SelectTrigger id="engagementModel">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ENGAGEMENT_MODELS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {label(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="feeType">Fee type</Label>
              <Select name="feeType" defaultValue={values.feeType ?? "PERCENTAGE_OF_BASE"}>
                <SelectTrigger id="feeType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {FEE_TYPES.map((f) => (
                    <SelectItem key={f} value={f}>
                      {label(f)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="feePercentage">Fee</Label>
              <PercentInput id="feePercentage" name="feePercentage" defaultValue={values.feePercentage} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="paymentTermsDays">Payment terms</Label>
              <Select name="paymentTermsDays" defaultValue={values.paymentTermsDays ? String(values.paymentTermsDays) : "30"}>
                <SelectTrigger id="paymentTermsDays">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_TERMS_DAYS.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {d} days
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="termsSignedDate">Terms signed</Label>
              <DateMenu id="termsSignedDate" name="termsSignedDate" defaultValue={values.termsSignedDate} />
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="Dates">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="targetShortlistDate">Target shortlist</Label>
              <DateMenu id="targetShortlistDate" name="targetShortlistDate" defaultValue={values.targetShortlistDate} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="targetCompletionDate">Target completion</Label>
              <DateMenu id="targetCompletionDate" name="targetCompletionDate" defaultValue={values.targetCompletionDate} />
            </div>
          </FormSection>

          <SectionDivider />

          <FormSection title="Ownership">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ownerId">Owner</Label>
              <Select name="ownerId" defaultValue={values.ownerId ?? currentUserId}>
                <SelectTrigger id="ownerId">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {users.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.firstName} {u.lastName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="source">Source</Label>
              <Select name="source" defaultValue={values.source ?? ""}>
                <SelectTrigger id="source" className={cn(errors.source && "border-[var(--color-warn)]")}>
                  <SelectValue placeholder="Select source" />
                </SelectTrigger>
                <SelectContent>
                  {MANDATE_SOURCES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {label(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-[var(--color-ink-subtle)]">Filled automatically when this mandate comes from an opportunity; required otherwise.</p>
              <FieldError message={errors.source?.[0]} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confidentiality">Confidentiality</Label>
              <Select name="confidentiality" defaultValue={values.confidentiality ?? "OPEN"}>
                <SelectTrigger id="confidentiality">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONFIDENTIALITIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {label(c)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="priority">Priority</Label>
              <Select name="priority" defaultValue={values.priority ?? "NORMAL"}>
                <SelectTrigger id="priority">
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
          </FormSection>

          {isEdit && unsavedCount > 0 ? <p className="pb-6 pt-4 text-[13px] text-[var(--color-ink-subtle)]">{unsavedCount} unsaved change{unsavedCount === 1 ? "" : "s"}</p> : <div className="pb-6" />}
        </div>
      </form>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard your changes?"
        description="What you've entered on this form will be lost."
        confirmLabel="Discard changes"
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => router.push(cancelHref)}
      />
    </>
  );
}
