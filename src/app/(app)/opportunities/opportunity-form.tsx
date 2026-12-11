"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/ui/money-input";
import { OrganisationCombobox } from "@/components/ui/organisation-combobox";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PillSelect } from "@/components/ui/pill-select";
import { RolePicker } from "@/components/ui/role-picker";
import { FormPageHeader } from "@/components/ui/form-page-header";
import { FormSection, SectionDivider } from "@/components/ui/form-section";
import { TypeToggle } from "@/components/ui/type-toggle";
import { FormErrorBanner, FieldError, FIELD_ERROR_BORDER } from "@/components/ui/form-error-banner";
import { useActionState } from "react";
import { cn } from "@/lib/utils";
import { label } from "@/lib/labels";
import { CURRENCIES, COUNTRIES } from "@/lib/iso";
import { CHANCE_OF_WINNING, EDITABLE_STAGES } from "@/lib/validation/opportunity";
import { PRACTICES, PRACTICE_LABEL, type Practice } from "@/lib/practices";
import type { OpportunityFormState } from "./actions";

const WHAT_IS_IT = [
  { value: "COMPANY", label: "A Company" },
  { value: "ROLE", label: "A Role" },
] as const;

const TYPES = ["RETAINED_SEARCH", "EXCLUSIVE_CONTINGENT", "CONTINGENT", "INTERIM_ASSIGNMENT", "TALENT_MAPPING", "ADVISORY", "UNKNOWN"];
const SOURCES = [
  "CANDIDATE_INTELLIGENCE",
  "REFERRAL",
  "FUND_INTRODUCTION",
  "CLIENT_INBOUND",
  "OUTBOUND",
  "EXISTING_RELATIONSHIP",
  "WEBSITE_INBOUND",
  "LINKEDIN",
  "EVENT",
  "OTHER",
];
const EMPLOYMENT_TYPES = ["PERMANENT", "INTERIM", "FRACTIONAL", "FIXED_TERM", "CONTRACT"];
// Round 11 Pack C (C2): Next step Type options, in this exact order.
const NEXT_STEP_TYPES = ["RESEARCH", "CALL", "EMAIL", "MEETING", "SEND_PROPOSAL", "FOLLOW_UP"];
const COUNTRY_OPTIONS = COUNTRIES.map((c) => ({ value: c.code, label: c.name }));

type RoleRow = { title: string; employmentType: string };

function emptyRole(): RoleRow {
  return { title: "", employmentType: "" };
}

/** Round 11 Pack C (C2): A Company or A Role, with Stage and value / Next step / Notes shared by both -- replaces the single-shape Round 5 form. */
export function OpportunityForm({
  action,
  people,
  users,
  currentUserId,
  defaultValues,
  submitLabel = "Create opportunity",
  presetOrganizationId,
  presetOrganizationName,
  presetPortfolioCompanyId,
  presetPortfolioCompanyName,
  cancelHref = "/opportunities",
}: {
  action: (state: OpportunityFormState, formData: FormData) => Promise<OpportunityFormState>;
  people: { id: string; firstName: string; lastName: string; roleAtFirmLabel?: string | null }[];
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  defaultValues?: Record<string, unknown>;
  submitLabel?: string;
  presetOrganizationId?: string;
  presetOrganizationName?: string;
  /** The portfolio company the role sits at, when distinct from the Client -- optional. */
  presetPortfolioCompanyId?: string;
  presetPortfolioCompanyName?: string;
  cancelHref?: string;
}) {
  const router = useRouter();
  const [state, formAction] = useActionState(action, {});
  const values = { ...defaultValues, ...(state.formValues ?? {}) } as Record<string, any>;
  const errors = state.errors ?? {};
  const isEdit = Boolean(defaultValues);

  const [kind, setKind] = useState<"COMPANY" | "ROLE">(values.kind ?? "ROLE");
  const [hiringOrganizationId, setHiringOrganizationId] = useState(values.hiringOrganizationId ?? presetOrganizationId ?? "");
  const [portfolioCompanyId, setPortfolioCompanyId] = useState(values.portfolioCompanyId ?? presetPortfolioCompanyId ?? "");
  const [practiceKeys, setPracticeKeys] = useState<string[]>(values.practiceAreaIds ?? []);
  const [role, setRole] = useState(values.potentialRoleTitle ?? "");
  const [employmentType, setEmploymentType] = useState(values.employmentType ?? "");
  const [roles, setRoles] = useState<RoleRow[]>(() => {
    const titles: string[] = values.roleTitles ?? [];
    const types: string[] = values.roleEmploymentTypes ?? [];
    return titles.length > 0 ? titles.map((title, i) => ({ title, employmentType: types[i] ?? "" })) : [emptyRole()];
  });
  const [leadContactPersonId, setLeadContactPersonId] = useState(values.leadContactPersonId ?? "");
  const [countryCode, setCountryCode] = useState(values.countryCode ?? "");
  const [city, setCity] = useState(values.city ?? "");
  const [estimatedFeeCurrency, setEstimatedFeeCurrency] = useState(values.estimatedFeeCurrency ?? "GBP");
  const [estimatedFeeAmount] = useState<string>(values.estimatedFeeAmount ? String(values.estimatedFeeAmount) : "");
  const [stage, setStage] = useState(values.stage ?? "SIGNAL_IDENTIFIED");
  const [chanceOfWinning, setChanceOfWinning] = useState<keyof typeof CHANCE_OF_WINNING>(values.chanceOfWinning ?? "MEDIUM");
  const [opportunityType, setOpportunityType] = useState(values.type ?? "UNKNOWN");
  const [source, setSource] = useState(values.source ?? "OTHER");
  const [ownerId, setOwnerId] = useState(values.ownerId ?? currentUserId);
  const [firstNextStepType, setFirstNextStepType] = useState(values.firstNextStepType ?? "");
  const [firstNextStepDueDate, setFirstNextStepDueDate] = useState(values.firstNextStepDueDate ?? "");
  const [firstNextStepNote, setFirstNextStepNote] = useState(values.firstNextStepNote ?? "");
  const [notes, setNotes] = useState(values.notes ?? "");
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Round 11 Pack C (C2) edge case: a company opportunity with roles, switched to A Role,
  // keeps its first role as the role (and keeps what's typed in every other shared field).
  function onKindChange(next: "COMPANY" | "ROLE") {
    if (next === "ROLE" && kind === "COMPANY" && !role && roles[0]?.title) {
      setRole(roles[0].title);
      setEmploymentType(roles[0].employmentType);
    }
    setKind(next);
    setDirty(true);
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && dirty) {
        e.preventDefault();
        setConfirmDiscard(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dirty]);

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
    if (dirty) setConfirmDiscard(true);
    else router.push(cancelHref);
  }

  return (
    <>
      <form action={formAction} onChange={() => setDirty(true)} className="flex flex-col">
        <FormPageHeader section="Opportunities" title={isEdit ? "Edit opportunity" : "New opportunity"} submitLabel={isEdit ? "Save changes" : submitLabel} onCancel={onCancel} maxWidthClassName="max-w-[920px]" />
        <input type="hidden" name="kind" value={kind} />

        <div className="mx-auto w-full max-w-[920px]">
          <FormErrorBanner message={state.message} errorCount={Object.keys(errors).length} className="mb-5" />

          <FormSection title="What is it">
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label>Type</Label>
              <TypeToggle options={WHAT_IS_IT} value={kind} onChange={onKindChange} />
            </div>
          </FormSection>

          <SectionDivider />

          {kind === "ROLE" ? (
            <FormSection title="The role">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="hiringOrganizationId">Client</Label>
                <OrganisationCombobox name="hiringOrganizationId" defaultId={hiringOrganizationId} defaultName={presetOrganizationName} onSelect={(o) => setHiringOrganizationId(o.id)} />
                <FieldError message={errors.hiringOrganizationId?.[0]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="portfolioCompanyId">Portfolio Company</Label>
                <OrganisationCombobox name="portfolioCompanyId" defaultId={portfolioCompanyId} defaultName={presetPortfolioCompanyName} onSelect={(o) => setPortfolioCompanyId(o.id)} />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="potentialRoleTitle">Role</Label>
                <RolePicker practices={practiceKeys as Practice[]} value={role} onChange={setRole} name="potentialRoleTitle" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="employmentType">Employment type</Label>
                <Select value={employmentType} onValueChange={setEmploymentType}>
                  <SelectTrigger id="employmentType">
                    <SelectValue placeholder="Select" />
                  </SelectTrigger>
                  <SelectContent>
                    {EMPLOYMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {label(t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input type="hidden" name="employmentType" value={employmentType} />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="leadContactPersonId">Client contact</Label>
                <Select value={leadContactPersonId} onValueChange={setLeadContactPersonId}>
                  <SelectTrigger id="leadContactPersonId">
                    <SelectValue placeholder="Select person" />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.firstName} {p.lastName}
                        {p.roleAtFirmLabel ? ` · ${p.roleAtFirmLabel}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input type="hidden" name="leadContactPersonId" value={leadContactPersonId} />
              </div>
              <div />

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="countryCode">Location</Label>
                <SearchableSelect id="countryCode" options={COUNTRY_OPTIONS} value={countryCode} onChange={setCountryCode} placeholder="Search countries" />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="city">City</Label>
                <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            </FormSection>
          ) : (
            <FormSection title="The company">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="hiringOrganizationId">Company</Label>
                <OrganisationCombobox name="hiringOrganizationId" defaultId={hiringOrganizationId} defaultName={presetOrganizationName} onSelect={(o) => setHiringOrganizationId(o.id)} />
                <FieldError message={errors.hiringOrganizationId?.[0]} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="leadContactPersonId">Client contact</Label>
                <Select value={leadContactPersonId} onValueChange={setLeadContactPersonId}>
                  <SelectTrigger id="leadContactPersonId">
                    <SelectValue placeholder="Select person" />
                  </SelectTrigger>
                  <SelectContent>
                    {people.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.firstName} {p.lastName}
                        {p.roleAtFirmLabel ? ` · ${p.roleAtFirmLabel}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <input type="hidden" name="leadContactPersonId" value={leadContactPersonId} />
              </div>

              <div className="col-span-2 flex gap-5">
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="countryCode">Location</Label>
                  <SearchableSelect id="countryCode" options={COUNTRY_OPTIONS} value={countryCode} onChange={setCountryCode} placeholder="Search countries" />
                </div>
                <div className="flex flex-1 flex-col gap-1.5">
                  <Label htmlFor="city">City</Label>
                  <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} />
                </div>
              </div>

              {roles.map((r, i) => (
                <div key={i} className="relative col-span-2">
                  <div className="grid grid-cols-2 gap-x-5">
                    <div className="flex flex-col gap-1.5">
                      <Label>Role</Label>
                      <RolePicker
                        practices={practiceKeys as Practice[]}
                        value={r.title}
                        onChange={(v) => setRoles((prev) => prev.map((row, idx) => (idx === i ? { ...row, title: v } : row)))}
                        name="roleTitles"
                      />
                    </div>
                    <div className="flex flex-col gap-1.5">
                      <Label>Employment type</Label>
                      <Select value={r.employmentType} onValueChange={(v) => setRoles((prev) => prev.map((row, idx) => (idx === i ? { ...row, employmentType: v } : row)))}>
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          {EMPLOYMENT_TYPES.map((t) => (
                            <SelectItem key={t} value={t}>
                              {label(t)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <input type="hidden" name="roleEmploymentTypes" value={r.employmentType} />
                    </div>
                  </div>
                  {roles.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setRoles((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label="Remove role"
                      className="absolute left-full top-8 ml-2 flex h-6 w-6 shrink-0 items-center justify-center text-[var(--color-ink-subtle)] hover:text-[var(--color-ink)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              ))}
              <div className="col-span-2">
                <button type="button" onClick={() => setRoles((prev) => [...prev, emptyRole()])} className="flex w-fit items-center gap-1.5 text-[13px] text-[var(--color-ink2)]">
                  <Plus className="h-3.5 w-3.5" /> Add a role
                </button>
              </div>
            </FormSection>
          )}

          <SectionDivider />

          <FormSection title="Stage and value">
            <div className="col-span-2 flex flex-col gap-1.5">
              <Label>Stage</Label>
              <div className="flex flex-wrap gap-2">
                {EDITABLE_STAGES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={isEdit}
                    onClick={() => {
                      setStage(s);
                      setDirty(true);
                    }}
                    className={cn(
                      "flex h-7 items-center rounded-full border px-3 text-[12.5px] font-medium transition-colors",
                      stage === s
                        ? "border-[var(--color-navy)] bg-[var(--color-navy)] text-[var(--color-navy-ink)]"
                        : "border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-active)]",
                      isEdit && "cursor-not-allowed opacity-60 hover:bg-[var(--color-surface)]",
                    )}
                  >
                    {label(s)}
                  </button>
                ))}
              </div>
              <input type="hidden" name="stage" value={stage} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="estimatedFeeAmount">Estimated fee</Label>
              <div className="flex gap-2">
                <Select value={estimatedFeeCurrency} onValueChange={setEstimatedFeeCurrency}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Estimated fee currency">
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
                <input type="hidden" name="estimatedFeeCurrency" value={estimatedFeeCurrency} />
                <MoneyInput key={`fee-${estimatedFeeAmount}`} id="estimatedFeeAmount" name="estimatedFeeAmount" currency={estimatedFeeCurrency} defaultValue={estimatedFeeAmount} className="flex-1" />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="chanceOfWinning">Chance of winning</Label>
              <Select value={chanceOfWinning} onValueChange={(v) => setChanceOfWinning(v as keyof typeof CHANCE_OF_WINNING)} disabled={isEdit}>
                <SelectTrigger id="chanceOfWinning">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low · {CHANCE_OF_WINNING.LOW}%</SelectItem>
                  <SelectItem value="MEDIUM">Medium · {CHANCE_OF_WINNING.MEDIUM}%</SelectItem>
                  <SelectItem value="HIGH">High · {CHANCE_OF_WINNING.HIGH}%</SelectItem>
                </SelectContent>
              </Select>
              <input type="hidden" name="chanceOfWinning" value={chanceOfWinning} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="expectedDecisionDate">Expected close</Label>
              <DateMenu id="expectedDecisionDate" name="expectedDecisionDate" defaultValue={values.expectedDecisionDate} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="type">Opportunity type</Label>
              <Select value={opportunityType} onValueChange={setOpportunityType}>
                <SelectTrigger id="type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="type" value={opportunityType} />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="source">Source</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger id="source">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SOURCES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {label(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input type="hidden" name="source" value={source} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ownerId">Owner</Label>
              <Select value={ownerId} onValueChange={setOwnerId}>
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
              <input type="hidden" name="ownerId" value={ownerId} />
            </div>

            <div className="col-span-2 flex flex-col gap-1.5">
              <Label>Practice</Label>
              <PillSelect options={PRACTICES.map((p) => ({ value: p, label: PRACTICE_LABEL[p] }))} value={practiceKeys} onChange={setPracticeKeys} multi />
              {practiceKeys.map((k) => (
                <input key={k} type="hidden" name="practiceAreaIds" value={k} />
              ))}
            </div>
          </FormSection>

          {!isEdit ? (
            <>
              <SectionDivider />
              <FormSection title="Next step">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="firstNextStepType">Type</Label>
                  <Select value={firstNextStepType} onValueChange={setFirstNextStepType}>
                    <SelectTrigger id="firstNextStepType" className={cn(errors.firstNextStepType && FIELD_ERROR_BORDER)}>
                      <SelectValue placeholder="Select" />
                    </SelectTrigger>
                    <SelectContent>
                      {NEXT_STEP_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {label(t)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <input type="hidden" name="firstNextStepType" value={firstNextStepType} />
                  <FieldError message={errors.firstNextStepType?.[0]} />
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="firstNextStepDueDate">Date</Label>
                  <DateMenu id="firstNextStepDueDate" name="firstNextStepDueDate" value={firstNextStepDueDate} onChange={setFirstNextStepDueDate} />
                </div>

                <div className="col-span-2 flex flex-col gap-1.5">
                  <Label htmlFor="firstNextStepNote">Note</Label>
                  <Textarea id="firstNextStepNote" name="firstNextStepNote" rows={2} value={firstNextStepNote} onChange={(e) => setFirstNextStepNote(e.target.value)} />
                </div>
              </FormSection>
            </>
          ) : null}

          <SectionDivider />
          <FormSection title="Notes">
            <div className="col-span-2 flex flex-col gap-1.5">
              <Textarea id="notes" name="notes" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-[110px]" placeholder="Anything else worth knowing" />
            </div>
          </FormSection>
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
