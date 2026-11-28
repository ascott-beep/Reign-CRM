/**
 * Round 6 Part C (O5): the organisation form's Strategy field only offers a
 * curated sentence-case list, built on top of the existing seeded
 * InvestorStrategy rows rather than deleting or renaming any of them
 * (additive-only) -- "Real Estate", "Fund of Funds" and "Impact" are simply
 * not offered here any more, and "Family Office" / "Corporate/Strategic
 * Investor" move to the Other company type selector instead.
 */
export const CURATED_STRATEGY_ORDER = ["Buyout", "Growth Equity", "Venture Capital", "Infrastructure", "Private Credit", "Secondaries", "Other"];

export const CURATED_STRATEGY_LABEL: Record<string, string> = {
  Buyout: "Buyout",
  "Growth Equity": "Growth",
  "Venture Capital": "Venture",
  Infrastructure: "Infrastructure",
  "Private Credit": "Private credit",
  Secondaries: "Secondaries",
  Other: "Other",
};

/** The "What is it" sub-type offered when "Other company" is selected (O5). */
export const OTHER_COMPANY_TYPE_ORDER = ["Family Office", "Corporate/Strategic Investor", "Other"];

export const OTHER_COMPANY_TYPE_LABEL: Record<string, string> = {
  "Family Office": "Family office",
  "Corporate/Strategic Investor": "Corporate investor",
  Other: "Other",
};

/** Display label anywhere a saved strategy name is shown back (record page, etc) -- keeps the curated wording consistent even though the stored row name is unchanged. */
export function curatedStrategyLabel(name: string): string {
  return CURATED_STRATEGY_LABEL[name] ?? OTHER_COMPANY_TYPE_LABEL[name] ?? name;
}
