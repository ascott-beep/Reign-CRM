/**
 * Round 6 P8: notice period is a plain value + unit pair on both
 * PersonFormValues and CandidateProfile (noticePeriodValue, noticePeriodUnit)
 * -- this maps that pair onto the five options the design calls for
 * (Immediate, 1/3/6/12 months), the same band-to-field idea O9's Employees
 * select uses, just a single value rather than a min/max range.
 */
export const NOTICE_PERIOD_OPTIONS: { value: string; label: string; months: number }[] = [
  { value: "immediate", label: "Immediate", months: 0 },
  { value: "1", label: "1 month", months: 1 },
  { value: "3", label: "3 months", months: 3 },
  { value: "6", label: "6 months", months: 6 },
  { value: "12", label: "12 months", months: 12 },
];

/** The select option matching a stored value/unit pair, or "" if it doesn't land on one of the five. */
export function noticePeriodOptionFor(value: number | null | undefined, unit: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value === 0) return "immediate";
  const isWeeks = (unit ?? "").toLowerCase().startsWith("week");
  const months = isWeeks ? Math.round(value / 4) : value;
  const match = NOTICE_PERIOD_OPTIONS.find((o) => o.months === months && o.value !== "immediate");
  return match?.value ?? "";
}

/** The value/unit pair to store for a chosen select option. */
export function noticePeriodFieldsFor(option: string): { noticePeriodValue: number; noticePeriodUnit: string } {
  const opt = NOTICE_PERIOD_OPTIONS.find((o) => o.value === option);
  if (!opt || opt.value === "immediate") return { noticePeriodValue: 0, noticePeriodUnit: "immediate" };
  return { noticePeriodValue: opt.months, noticePeriodUnit: "months" };
}

/** Plain display text for a stored value/unit pair, e.g. for a read-only fact row. Empty when nothing is set. */
export function noticePeriodDisplayLabel(value: number | null | undefined, unit: string | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (value === 0 || (unit ?? "").toLowerCase() === "immediate") return "Immediate";
  return `${value} ${value === 1 ? "month" : "months"}`;
}
