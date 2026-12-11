import "server-only";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { backfillMissingThreadIds } from "@/lib/mailbox-sync";

/**
 * Round 11 Pack C2 "Emails on records" E1/E3 -- one Activity row per
 * message, grouped here into threads for the Emails tab. A record's
 * "which emails" is exactly the links the Timeline already uses (see
 * src/lib/timeline.ts's own ACTIVITY_INCLUDE/where-clauses): an
 * organisation and a mandate/opportunity already pick up every matched
 * person's current employer and open mandates/opportunities at sync time
 * (src/lib/mailbox-sync.ts's linksForPerson), so "an organisation shows
 * emails with all its people" and "a mandate or opportunity shows emails
 * linked to it or to its client contacts" need no extra query here --
 * the same ActivityOrganization/ActivityMandate/ActivityOpportunity rows
 * the Timeline reads already cover it.
 */

const EMAIL_ACTIVITY_INCLUDE = {
  createdBy: true,
  people: { include: { person: true } },
  attachments: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.ActivityInclude;

type EmailActivity = Prisma.ActivityGetPayload<{ include: typeof EMAIL_ACTIVITY_INCLUDE }>;

export type EmailThreadRow = {
  /** Stable client-side id for this thread: the provider's thread id where known, else the one Activity's own id. Used for expand state and the E6 deep link. */
  threadKey: string;
  externalThreadId: string | null;
  /** The mailbox whose account this thread lives in -- only that user can open, reply to or forward it (E4/E5 "own connected mailbox" rule). */
  ownerUserId: string;
  latestActivityId: string;
  latestExternalMessageId: string | null;
  latestAt: Date;
  messageCount: number;
  fileCount: number;
  /** Names of everyone who sent a message in the thread, most recent sender first -- the "Grace Ferreira, Adam Scott" meta-line text. */
  participantNames: string[];
  subject: string | null;
  /** "Grace: " / "You: " already applied, first two sentences only -- null when the thread is privacy-redacted. */
  previewText: string | null;
  latestSenderInitials: string;
  latestSenderIsCurrentUser: boolean;
  private: boolean;
  /** Set only when this thread must render as "Email with <name>" and nothing else (Round 2 section 7 privacy rule, extended here to a whole thread since the private flag lives per message but the Emails tab groups by thread). */
  redactedName: string | null;
  /** False for a privacy-redacted thread or one synced into a colleague's mailbox -- no expand arrow at all (E4.1, privacy rule). */
  canOpen: boolean;
  /** Every message Activity id in the thread, oldest first -- used as a last-resort render when there's no externalThreadId to fetch live (a hand-logged email with no provider thread). */
  activityIds: string[];
};

function initialsOf(firstName: string, lastName: string): string {
  return `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase() || "?";
}

/** "First two sentences in full, never cut mid-word" -- splits on sentence-ending punctuation, never mid-word. */
function firstTwoSentences(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const sentences = trimmed.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [trimmed];
  return sentences.slice(0, 2).join("").trim();
}

async function groupIntoThreads(activities: EmailActivity[], viewerId: string): Promise<EmailThreadRow[]> {
  // E2 "fill it in as they are read" -- resolves missing thread ids for exactly the emails this record's Emails tab is about to show, then regroups with the freshly-found ids so a backfilled email joins its real thread immediately, no reload needed.
  const resolvedThreadIds = await backfillMissingThreadIds(
    activities.map((a) => ({ id: a.id, externalMessageId: a.externalMessageId, externalThreadId: a.externalThreadId, assignedOwnerId: a.assignedOwnerId })),
  );

  const groups = new Map<string, EmailActivity[]>();
  for (const activity of activities) {
    const threadId = resolvedThreadIds.get(activity.id) ?? activity.externalThreadId;
    const key = threadId ?? `single:${activity.id}`;
    const group = groups.get(key);
    if (group) group.push(activity);
    else groups.set(key, [activity]);
  }

  const rows: EmailThreadRow[] = [];
  for (const [key, group] of groups) {
    group.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime());
    const latest = group[0];
    if (!latest) continue;
    const ownerUserId = latest.assignedOwnerId;

    const isPrivate = group.some((a) => a.private);
    const canTogglePrivacy = viewerId === ownerUserId || group.some((a) => a.createdById === viewerId);
    const redacted = isPrivate && !canTogglePrivacy;
    const canOpen = !redacted && ownerUserId === viewerId;

    // Most recent sender first -- group is already sorted latest-first, so a single left-to-right pass gives that order for free.
    const participantNames: string[] = [];
    const seenNames = new Set<string>();
    for (const a of group) {
      const names = a.direction === "OUTBOUND" ? [`${a.createdBy.firstName} ${a.createdBy.lastName}`] : a.people.map((p) => `${p.person.firstName} ${p.person.lastName}`);
      for (const name of names) {
        if (!seenNames.has(name)) {
          seenNames.add(name);
          participantNames.push(name);
        }
      }
    }

    const fileCount = group.reduce((sum, a) => sum + a.attachments.length, 0);
    const latestSenderIsCurrentUser = latest.direction === "OUTBOUND" && latest.createdById === viewerId;
    const latestSenderName = latest.direction === "OUTBOUND" ? (latestSenderIsCurrentUser ? "You" : latest.createdBy.firstName) : (latest.people[0]?.person.firstName ?? participantNames[0]?.split(" ")[0] ?? "Contact");
    const latestSenderInitials =
      latest.direction === "OUTBOUND" ? initialsOf(latest.createdBy.firstName, latest.createdBy.lastName) : latest.people[0] ? initialsOf(latest.people[0].person.firstName, latest.people[0].person.lastName) : "?";

    rows.push({
      threadKey: key,
      externalThreadId: resolvedThreadIds.get(latest.id) ?? latest.externalThreadId,
      ownerUserId,
      latestActivityId: latest.id,
      latestExternalMessageId: latest.externalMessageId,
      latestAt: latest.occurredAt,
      messageCount: group.length,
      fileCount,
      participantNames,
      subject: redacted ? null : latest.subject,
      previewText: redacted ? null : `${latestSenderName}: ${firstTwoSentences(latest.summary ?? "")}`,
      latestSenderInitials,
      latestSenderIsCurrentUser,
      private: isPrivate,
      redactedName: redacted ? (participantNames.find((n) => n !== `${latest.createdBy.firstName} ${latest.createdBy.lastName}`) ?? participantNames[0] ?? "contact") : null,
      canOpen,
      activityIds: group.map((a) => a.id).reverse(),
    });
  }

  return rows.sort((a, b) => b.latestAt.getTime() - a.latestAt.getTime());
}

// A record's own email volume is small in practice; this cap just keeps one pathological record (thousands of synced emails) from reading unbounded rows, same spirit as the Timeline's own `take: 50` on its combined feed.
const RECORD_EMAIL_CAP = 500;

export async function getPersonEmailThreads(personId: string, viewerId: string): Promise<EmailThreadRow[]> {
  const links = await prisma.activityPerson.findMany({
    where: { personId, activity: { type: "EMAIL", archivedAt: null } },
    include: { activity: { include: EMAIL_ACTIVITY_INCLUDE } },
    take: RECORD_EMAIL_CAP,
  });
  return groupIntoThreads(links.map((l) => l.activity), viewerId);
}

export async function getOrganizationEmailThreads(organizationId: string, viewerId: string): Promise<EmailThreadRow[]> {
  const links = await prisma.activityOrganization.findMany({
    where: { organizationId, activity: { type: "EMAIL", archivedAt: null } },
    include: { activity: { include: EMAIL_ACTIVITY_INCLUDE } },
    take: RECORD_EMAIL_CAP,
  });
  return groupIntoThreads(links.map((l) => l.activity), viewerId);
}

export async function getOpportunityEmailThreads(opportunityId: string, viewerId: string): Promise<EmailThreadRow[]> {
  const links = await prisma.activityOpportunity.findMany({
    where: { opportunityId, activity: { type: "EMAIL", archivedAt: null } },
    include: { activity: { include: EMAIL_ACTIVITY_INCLUDE } },
    take: RECORD_EMAIL_CAP,
  });
  return groupIntoThreads(links.map((l) => l.activity), viewerId);
}

export async function getMandateEmailThreads(mandateId: string, viewerId: string): Promise<EmailThreadRow[]> {
  const links = await prisma.activityMandate.findMany({
    where: { mandateId, activity: { type: "EMAIL", archivedAt: null } },
    include: { activity: { include: EMAIL_ACTIVITY_INCLUDE } },
    take: RECORD_EMAIL_CAP,
  });
  return groupIntoThreads(links.map((l) => l.activity), viewerId);
}
