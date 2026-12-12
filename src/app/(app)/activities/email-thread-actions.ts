"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import * as gmail from "@/lib/gmail-client";
import { stripQuotedReply } from "@/lib/gmail-client";
import { linkInclude, type ComposerLinkContext } from "./activity-link";

/**
 * Round 11 Pack C2 E4/E5 -- the Emails tab's own server actions. Separate
 * from composer-actions.ts because these all centre on one already-synced
 * Gmail thread (externalThreadId) rather than logging a brand new,
 * unlinked Activity: opening a thread fetches it live from Gmail every
 * time (never from our own stored copy), and a reply/forward/download
 * only ever happens through the thread's own owner's mailbox.
 */

export type ThreadMessageView = {
  id: string;
  messageId: string;
  subject: string | null;
  fromName: string | null;
  fromAddress: string | null;
  to: string[];
  date: string;
  bodyText: string;
  attachments: { filename: string; mimeType: string; sizeBytes: number; attachmentId: string }[];
  /** True when this message was never in our own Activity table before this load -- i.e. not yet seen on a record's Emails tab, so E4.4 opens it by default alongside the newest message. */
  seenInAtlas: boolean;
  isOwnAccount: boolean;
};

async function ownGoogleConnection(ownerUserId: string) {
  return prisma.mailboxConnection.findFirst({ where: { userId: ownerUserId, provider: "GOOGLE", emailSyncEnabled: true, status: "ACTIVE" } });
}

/** E4.2 "Opening a thread loads its messages live from the provider." Only the thread's own mailbox owner may do this (privacy rule), so this throws rather than quietly returning someone else's mail. */
export async function getThreadMessagesAction(input: { ownerUserId: string; externalThreadId: string | null; fallbackActivityId: string }): Promise<{ messages: ThreadMessageView[] } | { error: string }> {
  const user = await requireUser();
  if (user.id !== input.ownerUserId) throw new PermissionError();

  if (!input.externalThreadId) {
    // No provider thread to fetch (a hand-logged email, or one not yet backfilled) -- render straight from what Atlas already has.
    const activity = await prisma.activity.findUnique({ where: { id: input.fallbackActivityId }, include: { people: { include: { person: true } }, createdBy: true } });
    if (!activity) return { error: "Could not load this thread" };
    const fromName = activity.direction === "OUTBOUND" ? `${activity.createdBy.firstName} ${activity.createdBy.lastName}` : activity.people[0] ? `${activity.people[0].person.firstName} ${activity.people[0].person.lastName}` : null;
    return {
      messages: [
        {
          id: activity.id,
          messageId: activity.externalMessageId ?? activity.id,
          subject: activity.subject,
          fromName,
          fromAddress: null,
          to: [],
          date: activity.occurredAt.toISOString(),
          bodyText: activity.fullNotes ?? activity.summary ?? "",
          attachments: [],
          seenInAtlas: true,
          isOwnAccount: activity.direction === "OUTBOUND",
        },
      ],
    };
  }

  const connection = await ownGoogleConnection(input.ownerUserId);
  if (!connection) return { error: "Could not load this thread" };

  try {
    const [liveMessages, knownActivities] = await Promise.all([
      gmail.getThread(connection, input.externalThreadId),
      prisma.activity.findMany({ where: { externalThreadId: input.externalThreadId, type: "EMAIL" }, select: { externalMessageId: true } }),
    ]);
    const knownMessageIds = new Set(knownActivities.map((a) => a.externalMessageId).filter((id): id is string => Boolean(id)));

    return {
      messages: liveMessages.map((m) => ({
        id: m.id,
        messageId: m.messageId,
        subject: m.subject,
        fromName: m.fromName,
        fromAddress: m.fromAddress,
        to: m.to,
        date: m.date.toISOString(),
        bodyText: stripQuotedReply(m.bodyText),
        attachments: m.attachments.map((a) => ({ filename: a.filename, mimeType: a.mimeType, sizeBytes: a.sizeBytes, attachmentId: a.providerAttachmentId })),
        seenInAtlas: knownMessageIds.has(m.messageId),
        isOwnAccount: m.fromAddress === connection.emailAddress.toLowerCase(),
      })),
    };
  } catch {
    return { error: "Could not load this thread" };
  }
}

function revalidateLinked(link: ComposerLinkContext) {
  revalidatePath("/tasks");
  if (link.opportunityId) revalidatePath(`/opportunities/${link.opportunityId}`);
  if (link.mandateId) revalidatePath(`/mandates/${link.mandateId}`);
  if (link.personId) revalidatePath(`/people/${link.personId}`);
  if (link.organizationId) revalidatePath(`/organisations/${link.organizationId}`);
}

/** E5: Reply, Reply all and Forward all send through this -- the only difference between them is what the client puts in `to`/`cc` and `body` before calling it. */
export async function sendThreadReplyAction(input: {
  link: ComposerLinkContext;
  ownerUserId: string;
  externalThreadId: string;
  inReplyToMessageId: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  body: string;
  attachments: File[];
  forwardAttachments?: { gmailMessageId: string; attachmentId: string; filename: string; mimeType: string }[];
}): Promise<void> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (user.id !== input.ownerUserId) throw new PermissionError();
  if (input.to.length === 0) throw new Error("Add at least one recipient.");

  const connection = await ownGoogleConnection(input.ownerUserId);
  if (!connection) throw new Error("Connect Gmail in Settings, Connections to send email.");

  const [uploaded, forwarded] = await Promise.all([
    Promise.all(input.attachments.map(async (file) => ({ filename: file.name, mimeType: file.type || "application/octet-stream", data: Buffer.from(await file.arrayBuffer()).toString("base64") }))),
    Promise.all(
      (input.forwardAttachments ?? []).map(async (a) => ({
        filename: a.filename,
        mimeType: a.mimeType,
        data: (await gmail.getAttachmentData(connection, a.gmailMessageId, a.attachmentId)).toString("base64"),
      })),
    ),
  ]);

  let messageId: string;
  try {
    messageId = await gmail.sendMail(connection, {
      to: input.to,
      cc: input.cc,
      bcc: input.bcc,
      subject: input.subject,
      body: input.body,
      attachments: [...uploaded, ...forwarded],
      inReplyToMessageId: input.inReplyToMessageId,
      threadId: input.externalThreadId,
    });
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : "Couldn't send that email.");
  }

  const toPeople = await prisma.person.findMany({ where: { workspaceId: user.workspaceId, primaryEmail: { in: input.to, mode: "insensitive" } }, select: { id: true } });

  await prisma.activity.create({
    data: {
      workspaceId: user.workspaceId,
      type: "EMAIL",
      direction: "OUTBOUND",
      subject: input.subject,
      occurredAt: new Date(),
      summary: input.body.split("\n").slice(0, 4).join("\n"),
      fullNotes: input.body,
      externalMessageId: messageId || undefined,
      externalThreadId: input.externalThreadId,
      createdById: user.id,
      assignedOwnerId: user.id,
      ...linkInclude(input.link),
      people: toPeople.length ? { create: toPeople.map((p) => ({ personId: p.id })) } : undefined,
    },
  });

  revalidateLinked(input.link);
}
