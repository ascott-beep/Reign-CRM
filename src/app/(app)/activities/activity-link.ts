/**
 * Shared, non-"use server" helpers for linking an Activity to records --
 * split out of composer-actions.ts because every export from a "use
 * server" file is treated as a Server Action by Next.js, which must be
 * async; linkInclude is a plain synchronous data builder, not an action
 * callable from the client, so it can't live there itself.
 */

export type ComposerLinkContext = {
  organizationId?: string;
  personId?: string;
  opportunityId?: string;
  mandateId?: string;
  candidateProcessId?: string;
  intelligenceItemId?: string;
};

export function linkInclude(link: ComposerLinkContext, personId?: string | null) {
  return {
    organizations: link.organizationId ? { create: [{ organizationId: link.organizationId }] } : undefined,
    people: personId ? { create: [{ personId }] } : undefined,
    opportunities: link.opportunityId ? { create: [{ opportunityId: link.opportunityId }] } : undefined,
    mandates: link.mandateId ? { create: [{ mandateId: link.mandateId }] } : undefined,
    candidateProcesses: link.candidateProcessId ? { create: [{ candidateProcessId: link.candidateProcessId }] } : undefined,
    intelligenceItems: link.intelligenceItemId ? { create: [{ intelligenceItemId: link.intelligenceItemId }] } : undefined,
  };
}
