import "server-only";
import { prisma } from "@/lib/prisma";
import { OPEN_OPPORTUNITY_STAGES } from "@/lib/rules";
import { baseUrl } from "@/lib/base-url";
import type { MailboxConnection } from "@prisma/client";
import * as graph from "@/lib/graph-client";
import * as gmail from "@/lib/gmail-client";

/** Reign Partners' own domain — section 7 "Never sync emails that are only between @reign.partners addresses." Single-tenant app; the same literal is already used in src/lib/email.ts. */
const INTERNAL_EMAIL_DOMAIN = "reign.partners";

/**
 * Section 7 "Use change notifications (Graph subscriptions, Gmail push)
 * with a 5-minute polling fallback." Microsoft needs nothing beyond the
 * app itself, so this always tries; Gmail watch needs a Google Cloud
 * Pub/Sub topic, so it only runs once GMAIL_PUBSUB_TOPIC is set — until
 * then Gmail relies on the polling fallback alone. Safe to call
 * repeatedly (renews before the ~2-day Graph expiry; re-subscribes if a
 * previous attempt never succeeded).
 */
export async function ensureChangeNotifications(connection: MailboxConnection) {
  if (connection.provider === "MICROSOFT") {
    const needsRenewal = !connection.graphSubscriptionId || !connection.graphSubscriptionExpiresAt || connection.graphSubscriptionExpiresAt.getTime() - 12 * 60 * 60 * 1000 < Date.now();
    if (!needsRenewal) return;
    try {
      const subscription = await graph.createMailSubscription(connection, `${baseUrl()}/api/webhooks/microsoft-graph`, connection.id);
      await prisma.mailboxConnection.update({
        where: { id: connection.id },
        data: { graphSubscriptionId: subscription.id, graphSubscriptionExpiresAt: new Date(subscription.expirationDateTime) },
      });
    } catch {
      // Not fatal — the polling cron still covers this mailbox every 5 minutes.
    }
    return;
  }

  if (connection.provider === "GOOGLE" && process.env.GMAIL_PUBSUB_TOPIC) {
    try {
      await gmail.watchMailbox(connection, process.env.GMAIL_PUBSUB_TOPIC);
    } catch {
      // Not fatal — same polling fallback applies.
    }
  }
}

/**
 * Round 11 Pack C review (item 18): never show the raw error text on the
 * Connections page -- one short plain line instead, matched against the
 * handful of failures that actually happen (an API switched off in Google
 * Cloud, a token that needs reconnecting, a rate limit), falling back to a
 * generic line for anything else. The raw error is still logged server-side
 * for diagnosis.
 */
function friendlySyncErrorMessage(kind: "email" | "calendar", error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  console.error(`[mailbox-sync:${kind}] sync failed:`, error);
  const label = kind === "email" ? "Email sync" : "Calendar sync";
  if (/calendar api.*(disabled|has not been used)/i.test(raw)) return `${label} failed: Google Calendar API is switched off in Google Cloud.`;
  if (/gmail api.*(disabled|has not been used)/i.test(raw)) return `${label} failed: Gmail API is switched off in Google Cloud.`;
  if (/invalid_grant|unauthorized|401|invalid credentials|token.*expired/i.test(raw)) return `${label} failed: this account needs reconnecting.`;
  if (/429|rate limit|quota/i.test(raw)) return `${label} failed: too many requests right now -- it will retry automatically.`;
  return `${label} failed. Try reconnecting this account if this keeps happening.`;
}

function isInternal(address: string) {
  return address.toLowerCase().endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);
}

async function findMatchedPersonIds(workspaceId: string, addresses: string[]): Promise<string[]> {
  const lower = [...new Set(addresses.map((a) => a.toLowerCase()).filter(Boolean))];
  if (lower.length === 0) return [];
  const people = await prisma.person.findMany({
    where: {
      workspaceId,
      archivedAt: null,
      OR: [{ primaryEmail: { in: lower, mode: "insensitive" } }, { secondaryEmail: { in: lower, mode: "insensitive" } }],
    },
    select: { id: true },
  });
  return people.map((p) => p.id);
}

async function findNeverSyncAddresses(userId: string): Promise<Set<string>> {
  const rows = await prisma.neverSyncAddress.findMany({ where: { userId }, select: { emailAddress: true } });
  return new Set(rows.map((r) => r.emailAddress.toLowerCase()));
}

type PersonLinks = { organizationId: string | null; opportunityIds: string[]; mandateIds: string[] };

/** Section 7 "Where a synced email shows: that person's history, their current company's history, and any open opportunity or mandate where they're a contact or candidate." */
async function linksForPerson(workspaceId: string, personId: string): Promise<PersonLinks> {
  const person = await prisma.person.findUniqueOrThrow({
    where: { id: personId },
    select: {
      currentOrganizationOverrideId: true,
      organizationAssociations: { take: 1, select: { organizationId: true } },
      employmentHistories: { take: 1, orderBy: { startDate: "desc" }, select: { organizationId: true } },
    },
  });
  const organizationId = person.currentOrganizationOverrideId ?? person.organizationAssociations[0]?.organizationId ?? person.employmentHistories[0]?.organizationId ?? null;

  const [openOpportunities, openMandatesDirect, openProcesses] = await Promise.all([
    prisma.opportunity.findMany({
      where: { workspaceId, archivedAt: null, stage: { in: OPEN_OPPORTUNITY_STAGES }, OR: [{ leadContactPersonId: personId }, { stakeholders: { some: { personId } } }] },
      select: { id: true },
    }),
    prisma.mandate.findMany({
      where: { workspaceId, archivedAt: null, status: { notIn: ["FILLED", "CANCELLED"] }, OR: [{ hiringManagerPersonId: personId }, { stakeholders: { some: { personId } } }] },
      select: { id: true },
    }),
    prisma.candidateProcess.findMany({
      where: { workspaceId, candidatePersonId: personId, stage: { notIn: ["PLACED", "REJECTED", "WITHDRAWN"] } },
      select: { mandateId: true },
    }),
  ]);

  const mandateIds = new Set([...openMandatesDirect.map((m) => m.id), ...openProcesses.map((p) => p.mandateId)]);
  return { organizationId, opportunityIds: openOpportunities.map((o) => o.id), mandateIds: [...mandateIds] };
}

function linkCreateInput(matchedPersonIds: string[], links: PersonLinks[]) {
  const organizationIds = new Set(links.map((l) => l.organizationId).filter((id): id is string => Boolean(id)));
  const opportunityIds = new Set(links.flatMap((l) => l.opportunityIds));
  const mandateIds = new Set(links.flatMap((l) => l.mandateIds));
  return {
    people: { create: matchedPersonIds.map((personId) => ({ personId })) },
    organizations: { create: [...organizationIds].map((organizationId) => ({ organizationId })) },
    opportunities: { create: [...opportunityIds].map((opportunityId) => ({ opportunityId })) },
    mandates: { create: [...mandateIds].map((mandateId) => ({ mandateId })) },
  };
}

type RawEmail = {
  messageId: string;
  /** Round 11 Pack C2 E2 -- only populated for Gmail; Graph/Outlook threading isn't in scope for this pack, so a Microsoft-synced email always shows as its own one-message thread. */
  threadId: string | null;
  attachments: { filename: string; mimeType: string; sizeBytes: number; providerAttachmentId: string }[];
  subject: string | null;
  bodyText: string;
  from: string;
  to: string[];
  cc: string[];
  occurredAt: Date;
};

function normalizeGraphMessage(m: graph.GraphMessage): RawEmail {
  return {
    messageId: m.internetMessageId,
    threadId: null,
    attachments: [],
    subject: m.subject,
    bodyText: m.body?.content ?? m.bodyPreview ?? "",
    from: m.from?.emailAddress?.address ?? "",
    to: (m.toRecipients ?? []).map((r) => r.emailAddress?.address ?? "").filter(Boolean),
    cc: (m.ccRecipients ?? []).map((r) => r.emailAddress?.address ?? "").filter(Boolean),
    occurredAt: new Date(m.sentDateTime ?? m.receivedDateTime),
  };
}

function normalizeGmailMessage(m: gmail.NormalizedEmail): RawEmail {
  return { messageId: m.messageId, threadId: m.threadId, attachments: m.attachments, subject: m.subject, bodyText: m.bodyText, from: m.from ?? "", to: m.to, cc: m.cc, occurredAt: m.date };
}

/** One connection's email sync: fetch what changed, keep only matched/non-internal/not-never-synced mail, upsert as EMAIL activities (idempotent on externalMessageId). */
export async function syncMailboxEmail(connection: MailboxConnection, workspaceId: string) {
  if (!connection.emailSyncEnabled) return { synced: 0 };

  const { messages, nextCursor } =
    connection.provider === "MICROSOFT" ? await graph.listMessagesDelta(connection) : await gmail.listMessagesDelta(connection);
  const normalized = connection.provider === "MICROSOFT" ? (messages as graph.GraphMessage[]).map(normalizeGraphMessage) : (messages as gmail.NormalizedEmail[]).map(normalizeGmailMessage);
  const neverSync = await findNeverSyncAddresses(connection.userId);

  let synced = 0;
  for (const email of normalized) {
    const allAddresses = [email.from, ...email.to, ...email.cc].filter(Boolean);
    if (!email.messageId || allAddresses.length === 0) continue;
    if (allAddresses.every(isInternal)) continue;
    if (allAddresses.some((a) => neverSync.has(a.toLowerCase()))) continue;

    const matchedPersonIds = await findMatchedPersonIds(workspaceId, allAddresses);
    if (matchedPersonIds.length === 0) continue;

    const existing = await prisma.activity.findUnique({ where: { externalMessageId: email.messageId } });
    if (existing) continue;

    const links = await Promise.all(matchedPersonIds.map((id) => linksForPerson(workspaceId, id)));
    const created = await prisma.activity.create({
      data: {
        workspaceId,
        type: "EMAIL",
        direction: isInternal(email.from) ? "OUTBOUND" : "INBOUND",
        subject: email.subject,
        occurredAt: email.occurredAt,
        summary: email.bodyText.slice(0, 2000),
        fullNotes: email.bodyText,
        externalMessageId: email.messageId,
        externalThreadId: email.threadId,
        createdById: connection.userId,
        assignedOwnerId: connection.userId,
        ...linkCreateInput(matchedPersonIds, links),
      },
    });
    if (email.attachments.length) {
      await prisma.emailAttachment.createMany({ data: email.attachments.map((a) => ({ activityId: created.id, ...a })) });
    }
    synced += 1;
  }

  await prisma.mailboxConnection.update({ where: { id: connection.id }, data: { emailSyncCursor: nextCursor || connection.emailSyncCursor, lastEmailSyncAt: new Date(), status: "ACTIVE", lastErrorMessage: null } });
  return { synced };
}

type RawEvent = { externalId: string; subject: string | null; attendeeEmails: string[]; start: Date; end: Date };

function normalizeGraphEvent(e: graph.GraphEvent): RawEvent {
  return {
    externalId: e.iCalUId,
    subject: e.subject,
    attendeeEmails: (e.attendees ?? []).map((a) => a.emailAddress?.address?.toLowerCase() ?? "").filter(Boolean),
    start: new Date(e.start.dateTime),
    end: new Date(e.end.dateTime),
  };
}

function normalizeGmailEvent(e: gmail.NormalizedEvent): RawEvent {
  return { externalId: e.id, subject: e.subject, attendeeEmails: e.attendeeEmails, start: e.start, end: e.end };
}

/** Section 7 "Calendar: meetings with matched people log themselves as Meeting activities, which feeds the status dots." */
export async function syncMailboxCalendar(connection: MailboxConnection, workspaceId: string) {
  if (!connection.calendarSyncEnabled) return { synced: 0 };

  const { events, nextCursor } =
    connection.provider === "MICROSOFT" ? await graph.listCalendarEventsDelta(connection) : await gmail.listCalendarEventsDelta(connection);
  const normalized = connection.provider === "MICROSOFT" ? (events as graph.GraphEvent[]).map(normalizeGraphEvent) : (events as gmail.NormalizedEvent[]).map(normalizeGmailEvent);

  let synced = 0;
  for (const event of normalized) {
    const externalMessageId = `calendar:${connection.id}:${event.externalId}`;
    const matchedPersonIds = await findMatchedPersonIds(workspaceId, event.attendeeEmails);
    if (matchedPersonIds.length === 0) continue;

    const existing = await prisma.activity.findUnique({ where: { externalMessageId } });
    if (existing) continue;

    const links = await Promise.all(matchedPersonIds.map((id) => linksForPerson(workspaceId, id)));
    await prisma.activity.create({
      data: {
        workspaceId,
        type: "MEETING",
        direction: "NOT_APPLICABLE",
        subject: event.subject,
        occurredAt: event.start,
        durationMinutes: Math.round((event.end.getTime() - event.start.getTime()) / 60000),
        externalMessageId,
        createdById: connection.userId,
        assignedOwnerId: connection.userId,
        ...linkCreateInput(matchedPersonIds, links),
      },
    });
    synced += 1;
  }

  await prisma.mailboxConnection.update({ where: { id: connection.id }, data: { calendarSyncCursor: nextCursor || connection.calendarSyncCursor, lastCalendarSyncAt: new Date(), calendarStatus: "ACTIVE", calendarLastErrorMessage: null } });
  return { synced };
}

/**
 * The polling fallback (and webhook handlers) call this for one connection;
 * errors are recorded on the connection rather than thrown, so one broken
 * mailbox doesn't stop the batch. Round 11 Pack C review (item 18): email
 * and calendar are synced and failed independently -- a broken calendar
 * (e.g. the Calendar API switched off in Google Cloud) must never stop
 * email from syncing, or mark email as needing attention too.
 */
export async function syncMailboxConnection(connectionId: string) {
  const connection = await prisma.mailboxConnection.findUniqueOrThrow({ where: { id: connectionId }, include: { user: { select: { workspaceId: true } } } });
  if (connection.status === "DISCONNECTED") return;

  const [emailOutcome, calendarOutcome] = await Promise.all([
    syncMailboxEmail(connection, connection.user.workspaceId).catch(async (error) => {
      await prisma.mailboxConnection.update({ where: { id: connectionId }, data: { status: "ERROR", lastErrorMessage: friendlySyncErrorMessage("email", error) } });
      return null;
    }),
    syncMailboxCalendar(connection, connection.user.workspaceId).catch(async (error) => {
      await prisma.mailboxConnection.update({ where: { id: connectionId }, data: { calendarStatus: "ERROR", calendarLastErrorMessage: friendlySyncErrorMessage("calendar", error) } });
      return null;
    }),
  ]);

  if (!emailOutcome && !calendarOutcome) throw new Error("Both email and calendar sync failed -- see the connection's own error messages.");
  return { emailSynced: emailOutcome?.synced ?? 0, calendarSynced: calendarOutcome?.synced ?? 0 };
}

/**
 * Round 11 Pack C2 E2 "Existing emails without a thread id: fill it in as
 * they are read ... No script." Called from the Emails tab's own data layer
 * with just the activities it's about to show -- a Gmail-synced email from
 * before externalThreadId existed only has its RFC822 Message-Id header
 * saved, so the thread id is found by searching Gmail for that header, one
 * connection lookup per distinct mailbox owner. Not fatal: a disconnected
 * mailbox or a failed lookup just leaves that email as its own one-message
 * thread for this read, same as before the backfill existed.
 */
export async function backfillMissingThreadIds(
  activities: { id: string; externalMessageId: string | null; externalThreadId: string | null; assignedOwnerId: string }[],
): Promise<Map<string, string>> {
  const resolved = new Map<string, string>();
  const missing = activities.filter((a) => !a.externalThreadId && a.externalMessageId).slice(0, 50);
  if (missing.length === 0) return resolved;

  const ownerIds = [...new Set(missing.map((a) => a.assignedOwnerId))];
  const connections = await prisma.mailboxConnection.findMany({ where: { userId: { in: ownerIds }, provider: "GOOGLE", status: "ACTIVE" } });
  const connectionByUser = new Map(connections.map((c) => [c.userId, c]));

  for (const activity of missing) {
    const connection = connectionByUser.get(activity.assignedOwnerId);
    if (!connection) continue;
    try {
      const threadId = await gmail.getThreadIdForMessageId(connection, activity.externalMessageId!);
      if (!threadId) continue;
      await prisma.activity.update({ where: { id: activity.id }, data: { externalThreadId: threadId } });
      resolved.set(activity.id, threadId);
    } catch {
      // Not fatal -- tried again next time this record's Emails tab is read.
    }
  }

  return resolved;
}
