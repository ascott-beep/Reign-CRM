import "server-only";
import { prisma } from "@/lib/prisma";
import { isTodayInLondon, isYesterdayInLondon, formatTime, formatDateTime } from "@/lib/datetime";
import type { RecordContext as RecordContextInput } from "./apply";

/**
 * Plain (non-"use server") helpers shared by actions.ts and [id]/page.tsx --
 * kept out of actions.ts because that file's "use server" directive requires
 * every top-level export to be an async function; these two are not.
 */

/** "Today, 17:22" / "Yesterday, 17:22" / a full date, London time. */
export function friendlyDateTime(date: Date): string {
  if (isTodayInLondon(date)) return `Today, ${formatTime(date)}`;
  if (isYesterdayInLondon(date)) return `Yesterday, ${formatTime(date)}`;
  return formatDateTime(date);
}

/**
 * Round 11 Pack C (C7 item 6): a clean seam for C8/C9 to slot their own
 * review bodies into, without restructuring the in-dialog review's state
 * machine. "Who was on the call" decides candidate vs client the same way
 * the rest of the app tells the two apart (Person.personTypes); "where it
 * was added" decides opportunity vs mandate. Every variant renders through
 * the same generic review (summary, Suggested updates, Tasks) today -- C8
 * and C9 give "mandate-client"/"mandate-candidate" their own bodies later.
 */
export type CallReviewVariant = "opportunity-client" | "mandate-client" | "mandate-candidate" | "generic";

export function callReviewVariant(recordContext: RecordContextInput, withPeopleTypes: string[][]): CallReviewVariant {
  const isCandidateCall = withPeopleTypes.some((types) => types.includes("CANDIDATE"));
  if (recordContext.mandateId) return isCandidateCall ? "mandate-candidate" : "mandate-client";
  if (recordContext.opportunityId) return "opportunity-client";
  return "generic";
}

/** Shared by [id]/page.tsx and readCallNotesAction's return value -- the record label/meta line/client-vs-candidate heading choice shown atop the review, built the same way in both places. */
export async function buildCallDisplayMeta(input: {
  recordContext: RecordContextInput;
  withPersonIds: string[];
  occurredAt: Date;
  currentUserFullName?: string;
}): Promise<{ recordLabel: string; metaLine: string; isClientCall: boolean; withPeopleTypes: string[][]; withNames: string; dateTimeLabel: string; roleAtOrgLabel: string | null }> {
  const [withPeople, opportunity, mandate] = await Promise.all([
    input.withPersonIds.length > 0
      ? prisma.person.findMany({ where: { id: { in: input.withPersonIds } }, select: { id: true, firstName: true, lastName: true, personTypes: true } })
      : Promise.resolve([]),
    input.recordContext.opportunityId ? prisma.opportunity.findUnique({ where: { id: input.recordContext.opportunityId }, include: { hiringOrganization: true } }) : Promise.resolve(null),
    input.recordContext.mandateId ? prisma.mandate.findUnique({ where: { id: input.recordContext.mandateId }, include: { hiringOrganization: true } }) : Promise.resolve(null),
  ]);

  const isClientCall = Boolean(opportunity || mandate);
  const recordLabel = opportunity
    ? opportunity.potentialRoleTitle ?? opportunity.name
    : mandate
      ? mandate.title
      : withPeople.map((p) => `${p.firstName} ${p.lastName}`).join(", ") || "this call";
  const orgLine = opportunity
    ? `${opportunity.hiringOrganization.name} · ${opportunity.potentialRoleTitle ?? opportunity.name}`
    : mandate
      ? `${mandate.hiringOrganization.name} · ${mandate.title}`
      : null;
  const metaParts = isClientCall ? [orgLine, friendlyDateTime(input.occurredAt)] : [friendlyDateTime(input.occurredAt), input.currentUserFullName];

  // Round 11 Pack C (C8/C9): the mandate-client and mandate-candidate reviews
  // show "With {person}" themselves -- `recordLabel`/`metaLine` above keep
  // their original meaning (the record's own name / the generic review's
  // context line) so review-client.tsx and the generic in-dialog ReviewStep
  // are unaffected; these three fields are the ones those two reviews use.
  const withNames = withPeople.map((p) => `${p.firstName} ${p.lastName}`).join(", ") || "this call";
  const roleAtOrgLabel = opportunity
    ? `${opportunity.potentialRoleTitle ?? opportunity.name} at ${opportunity.hiringOrganization.name}`
    : mandate
      ? `${mandate.title} at ${mandate.hiringOrganization.name}`
      : null;

  return {
    recordLabel,
    metaLine: metaParts.filter(Boolean).join(" · "),
    isClientCall,
    withPeopleTypes: withPeople.map((p) => p.personTypes),
    withNames,
    dateTimeLabel: friendlyDateTime(input.occurredAt),
    roleAtOrgLabel,
  };
}
