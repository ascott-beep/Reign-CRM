import "server-only";
import { prisma } from "@/lib/prisma";
import * as gmail from "@/lib/gmail-client";
import { label } from "@/lib/labels";
import type { mandateVisibilityWhere } from "@/lib/permissions";

export type WeekAheadEvent = {
  start: Date;
  title: string;
  subLabel: string | null;
  /** An Atlas record to link this row to -- takes priority over externalHref. */
  href: string | null;
  /** The Google Calendar event itself, used when there's no matching Atlas record. */
  externalHref: string | null;
};

function personSubLabel(person: {
  currentOrganizationOverride: { name: string } | null;
  employmentHistories: { jobTitle: string; organization: { name: string } | null; employerNameFallback: string | null }[];
}): string | null {
  const current = person.employmentHistories[0];
  const orgName = person.currentOrganizationOverride?.name ?? current?.organization?.name ?? current?.employerNameFallback ?? null;
  const jobTitle = current?.jobTitle ?? null;
  if (orgName && jobTitle) return `${orgName} · ${jobTitle}`;
  return orgName;
}

/**
 * Round 11 Pack B item 1's "Your week" box: the next 3 events in the coming
 * 7 days, merged from the signed-in user's connected Google Calendar (every
 * event, matched to an Atlas record or not) and Atlas-logged interviews
 * (which may never appear on a calendar at all -- e.g. a phone screen
 * entered straight into the interview dialog).
 */
export async function getWeekAheadEvents(
  user: { id: string; workspaceId: string },
  mandateWhere: ReturnType<typeof mandateVisibilityWhere>,
  now: Date,
  windowEnd: Date,
): Promise<{ events: WeekAheadEvent[]; calendarConnected: boolean }> {
  const [connection, interviews] = await Promise.all([
    prisma.mailboxConnection.findFirst({
      where: { userId: user.id, provider: "GOOGLE", calendarSyncEnabled: true, status: "ACTIVE" },
    }),
    prisma.interview.findMany({
      where: {
        scheduledStart: { gte: now, lte: windowEnd },
        outcome: "SCHEDULED",
        candidateProcess: { mandate: { workspaceId: user.workspaceId, archivedAt: null, ...mandateWhere }, candidatePerson: { archivedAt: null } },
      },
      select: {
        scheduledStart: true,
        type: true,
        candidateProcess: {
          select: {
            mandateId: true,
            candidatePerson: { select: { firstName: true, lastName: true } },
          },
        },
      },
    }),
  ]);

  const events: WeekAheadEvent[] = interviews.map((i) => ({
    start: i.scheduledStart,
    title: `${label(i.type)} with ${i.candidateProcess.candidatePerson.firstName} ${i.candidateProcess.candidatePerson.lastName}`,
    subLabel: null,
    href: `/mandates/${i.candidateProcess.mandateId}`,
    externalHref: null,
  }));

  if (!connection) {
    events.sort((a, b) => a.start.getTime() - b.start.getTime());
    return { events: events.slice(0, 3), calendarConnected: false };
  }

  const calendarEvents = await gmail.listUpcomingCalendarEvents(connection, { timeMin: now, timeMax: windowEnd }).catch(() => []);
  const allEmails = [...new Set(calendarEvents.flatMap((e) => e.attendeeEmails))];
  const people = allEmails.length
    ? await prisma.person.findMany({
        where: {
          workspaceId: user.workspaceId,
          archivedAt: null,
          OR: [{ primaryEmail: { in: allEmails, mode: "insensitive" } }, { secondaryEmail: { in: allEmails, mode: "insensitive" } }],
        },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          primaryEmail: true,
          secondaryEmail: true,
          currentOrganizationOverride: { select: { name: true } },
          employmentHistories: { orderBy: { startDate: "desc" }, take: 1, select: { jobTitle: true, organization: { select: { name: true } }, employerNameFallback: true } },
        },
      })
    : [];
  const peopleByEmail = new Map<string, (typeof people)[number]>();
  for (const p of people) {
    if (p.primaryEmail) peopleByEmail.set(p.primaryEmail.toLowerCase(), p);
    if (p.secondaryEmail) peopleByEmail.set(p.secondaryEmail.toLowerCase(), p);
  }

  for (const e of calendarEvents) {
    const matched = e.attendeeEmails.map((email) => peopleByEmail.get(email)).find((p): p is (typeof people)[number] => Boolean(p));
    events.push({
      start: e.start,
      title: e.subject || "Untitled event",
      subLabel: matched ? personSubLabel(matched) : null,
      href: matched ? `/people/${matched.id}` : null,
      externalHref: matched ? null : e.htmlLink,
    });
  }

  events.sort((a, b) => a.start.getTime() - b.start.getTime());
  return { events: events.slice(0, 3), calendarConnected: true };
}
