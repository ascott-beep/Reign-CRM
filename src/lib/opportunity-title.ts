/**
 * Round 11 Pack C review (item 8): the opportunity's own title, computed at
 * read time from its own fields rather than trusted from the stored `name`
 * column -- a role opportunity reads "Financial Controller at Meritas Health
 * Diagnostics" (role at company), never "Meritas Health Diagnostics ·
 * Financial Controller"; a company opportunity is just the company name.
 * Computing this at read time (instead of only at creation) means an
 * opportunity created by an older or different path, with the wrong order
 * already stored in `name`, still shows correctly everywhere this is used.
 */
export function opportunityDisplayTitle(opp: {
  kind: "COMPANY" | "ROLE";
  name: string;
  potentialRoleTitle: string | null;
  hiringOrganization: { name: string };
  portfolioCompany?: { name: string } | null;
}): string {
  const companyName = opp.portfolioCompany?.name ?? opp.hiringOrganization.name;
  if (opp.kind === "ROLE" && opp.potentialRoleTitle) return `${opp.potentialRoleTitle} at ${companyName}`;
  return companyName;
}
