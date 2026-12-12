import "server-only";
import { getValidAccessToken } from "@/lib/mailbox-token";
import type { MailboxConnection } from "@prisma/client";

const GMAIL_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
const CALENDAR_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary";

async function gmailFetch(connection: MailboxConnection, path: string, init?: RequestInit) {
  const accessToken = await getValidAccessToken(connection);
  const res = await fetch(`${path.startsWith("http") ? path : `${GMAIL_BASE}${path}`}`, {
    ...init,
    headers: { ...init?.headers, Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Gmail API ${path} failed (${res.status}): ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

type GmailHeader = { name: string; value: string };
type GmailPart = { mimeType: string; filename?: string; body?: { data?: string; attachmentId?: string; size?: number }; parts?: GmailPart[] };
type GmailRawMessage = { id: string; threadId?: string; snippet?: string; payload?: { headers?: GmailHeader[] } & GmailPart; internalDate?: string };

export type NormalizedAttachment = { filename: string; mimeType: string; sizeBytes: number; providerAttachmentId: string };

export type NormalizedEmail = {
  id: string;
  messageId: string;
  threadId: string | null;
  subject: string | null;
  from: string | null;
  to: string[];
  cc: string[];
  bodyText: string;
  date: Date;
  attachments: NormalizedAttachment[];
};

function headerValue(headers: GmailHeader[], name: string): string | null {
  return headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ?? null;
}

function extractAddresses(headerVal: string | null): string[] {
  if (!headerVal) return [];
  // "Name <addr@x.com>, addr2@y.com" -> ["addr@x.com", "addr2@y.com"]
  return headerVal
    .split(",")
    .map((s) => s.match(/<([^>]+)>/)?.[1]?.trim().toLowerCase() ?? s.trim().toLowerCase())
    .filter(Boolean);
}

/** "Grace Ferreira <grace@x.com>" -> { name: "Grace Ferreira", address: "grace@x.com" }; falls back to the address alone when there's no display name. */
function parseFromHeader(headerVal: string | null): { name: string | null; address: string | null } {
  if (!headerVal) return { name: null, address: null };
  const match = headerVal.match(/^"?([^"<]*)"?\s*<([^>]+)>$/);
  if (match) return { name: (match[1] ?? "").trim() || null, address: (match[2] ?? "").trim().toLowerCase() };
  return { name: null, address: headerVal.trim().toLowerCase() };
}

function findTextPart(part: GmailPart | undefined): string {
  if (!part) return "";
  if (part.mimeType === "text/plain" && part.body?.data) return Buffer.from(part.body.data, "base64url").toString("utf8");
  for (const child of part.parts ?? []) {
    const found = findTextPart(child);
    if (found) return found;
  }
  return "";
}

/** Round 11 Pack C2 E2: a part is an attachment, not inline body text, once it carries an attachmentId -- walks the whole MIME tree since attachments can be nested under multipart/mixed > multipart/alternative etc. */
function findAttachments(part: GmailPart | undefined): NormalizedAttachment[] {
  if (!part) return [];
  const own: NormalizedAttachment[] =
    part.filename && part.body?.attachmentId ? [{ filename: part.filename, mimeType: part.mimeType, sizeBytes: part.body.size ?? 0, providerAttachmentId: part.body.attachmentId }] : [];
  return [...own, ...(part.parts ?? []).flatMap(findAttachments)];
}

/** Round 11 Pack C2 E4: strips a quoted earlier reply (the ">" block, or Gmail/Outlook's "On ... wrote:" preamble) so the open message's body shows only what that message actually added. */
export function stripQuotedReply(bodyText: string): string {
  const lines = bodyText.split("\n");
  const cutAt = lines.findIndex((line) => /^\s*On .+wrote:\s*$/.test(line) || /^>/.test(line));
  return (cutAt === -1 ? lines : lines.slice(0, cutAt)).join("\n").trimEnd();
}

function normalize(raw: GmailRawMessage): NormalizedEmail {
  const headers = raw.payload?.headers ?? [];
  return {
    id: raw.id,
    messageId: headerValue(headers, "Message-Id") ?? raw.id,
    threadId: raw.threadId ?? null,
    subject: headerValue(headers, "Subject"),
    from: extractAddresses(headerValue(headers, "From"))[0] ?? null,
    to: extractAddresses(headerValue(headers, "To")),
    cc: extractAddresses(headerValue(headers, "Cc")),
    bodyText: findTextPart(raw.payload) || raw.snippet || "",
    date: raw.internalDate ? new Date(Number(raw.internalDate)) : new Date(),
    attachments: findAttachments(raw.payload),
  };
}

export type ThreadMessage = {
  id: string;
  messageId: string;
  threadId: string;
  subject: string | null;
  fromName: string | null;
  fromAddress: string | null;
  to: string[];
  date: Date;
  bodyText: string;
  attachments: NormalizedAttachment[];
};

function normalizeThreadMessage(raw: GmailRawMessage): ThreadMessage {
  const headers = raw.payload?.headers ?? [];
  const from = parseFromHeader(headerValue(headers, "From"));
  return {
    id: raw.id,
    messageId: headerValue(headers, "Message-Id") ?? raw.id,
    threadId: raw.threadId ?? raw.id,
    subject: headerValue(headers, "Subject"),
    fromName: from.name,
    fromAddress: from.address,
    to: extractAddresses(headerValue(headers, "To")),
    date: raw.internalDate ? new Date(Number(raw.internalDate)) : new Date(),
    bodyText: findTextPart(raw.payload) || raw.snippet || "",
    attachments: findAttachments(raw.payload),
  };
}

/** Round 11 Pack C2 E2 backfill: an email synced before externalThreadId existed only has the RFC822 Message-Id header saved, not Gmail's internal message id, so the thread id is looked up by searching for that header rather than fetching the message directly. */
export async function getThreadIdForMessageId(connection: MailboxConnection, rfc822MessageId: string): Promise<string | null> {
  const list = await gmailFetch(connection, `/messages?q=${encodeURIComponent(`rfc822msgid:${rfc822MessageId}`)}`);
  const first = list?.messages?.[0];
  return first?.threadId ?? null;
}

/** Round 11 Pack C2 E4: the live, always-current view of a thread's messages -- oldest first, full bodies and attachments included, never read from our own stored copy. */
export async function getThread(connection: MailboxConnection, threadId: string): Promise<ThreadMessage[]> {
  const thread = await gmailFetch(connection, `/threads/${threadId}?format=full`);
  const messages: GmailRawMessage[] = thread?.messages ?? [];
  return messages.map(normalizeThreadMessage).sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Round 11 Pack C2 E4: attachment bytes are never stored -- fetched from Gmail by id only when a user opens or downloads one, or forwards the message that carries it. */
export async function getAttachmentData(connection: MailboxConnection, gmailMessageId: string, attachmentId: string): Promise<Buffer> {
  const res = await gmailFetch(connection, `/messages/${gmailMessageId}/attachments/${attachmentId}`);
  return Buffer.from(res.data, "base64url");
}

/** First sync (no cursor): recent inbox+sent mail. Later syncs: Gmail's history API, scoped to what changed since the stored historyId. */
export async function listMessagesDelta(connection: MailboxConnection): Promise<{ messages: NormalizedEmail[]; nextCursor: string }> {
  let messageIds: string[] = [];
  let nextCursor = connection.emailSyncCursor ?? "";

  if (!connection.emailSyncCursor) {
    const list = await gmailFetch(connection, "/messages?maxResults=50&q=newer_than:30d");
    messageIds = (list?.messages ?? []).map((m: { id: string }) => m.id);
    const profile = await gmailFetch(connection, "/profile");
    nextCursor = String(profile?.historyId ?? "");
  } else {
    try {
      const history = await gmailFetch(connection, `/history?startHistoryId=${connection.emailSyncCursor}&historyTypes=messageAdded`);
      const seen = new Set<string>();
      for (const h of history?.history ?? []) {
        for (const added of h.messagesAdded ?? []) {
          if (!seen.has(added.message.id)) {
            seen.add(added.message.id);
            messageIds.push(added.message.id);
          }
        }
      }
      nextCursor = String(history?.historyId ?? connection.emailSyncCursor);
    } catch {
      // historyId too old (Gmail purges after ~30 days) — fall back to a fresh short window instead of failing the sync.
      const list = await gmailFetch(connection, "/messages?maxResults=50&q=newer_than:1d");
      messageIds = (list?.messages ?? []).map((m: { id: string }) => m.id);
      const profile = await gmailFetch(connection, "/profile");
      nextCursor = String(profile?.historyId ?? connection.emailSyncCursor);
    }
  }

  const messages: NormalizedEmail[] = [];
  for (const id of messageIds) {
    const full = await gmailFetch(connection, `/messages/${id}?format=full`);
    messages.push(normalize(full));
  }
  return { messages, nextCursor };
}

export type OutgoingAttachment = { filename: string; mimeType: string; data: string };

/** C6: "To" takes several addresses now (plus optional Cc/Bcc and file attachments), so the raw RFC822 message is built as multipart/mixed whenever there's at least one attachment. Round 11 Pack C2 E5: an optional threadId keeps a reply/forward in the same Gmail conversation instead of starting a new one. */
export async function sendMail(
  connection: MailboxConnection,
  input: { to: string[]; cc?: string[]; bcc?: string[]; subject: string; body: string; attachments?: OutgoingAttachment[]; inReplyToMessageId?: string; threadId?: string },
): Promise<string> {
  const headerLines = [
    `To: ${input.to.join(", ")}`,
    input.cc?.length ? `Cc: ${input.cc.join(", ")}` : null,
    input.bcc?.length ? `Bcc: ${input.bcc.join(", ")}` : null,
    `Subject: ${input.subject}`,
    input.inReplyToMessageId ? `In-Reply-To: ${input.inReplyToMessageId}` : null,
    input.inReplyToMessageId ? `References: ${input.inReplyToMessageId}` : null,
  ].filter((l): l is string => l !== null);

  let raw: string;
  if (input.attachments?.length) {
    const boundary = `atlas_${Math.random().toString(36).slice(2)}`;
    const bodyLines = [
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "",
      input.body,
      "",
      ...input.attachments.flatMap((a) => [
        `--${boundary}`,
        `Content-Type: ${a.mimeType}`,
        "Content-Transfer-Encoding: base64",
        `Content-Disposition: attachment; filename="${a.filename}"`,
        "",
        a.data,
        "",
      ]),
      `--${boundary}--`,
    ];
    raw = Buffer.from([...headerLines, `Content-Type: multipart/mixed; boundary="${boundary}"`, "", ...bodyLines].join("\r\n")).toString("base64url");
  } else {
    raw = Buffer.from([...headerLines, "Content-Type: text/plain; charset=utf-8", "", input.body].join("\r\n")).toString("base64url");
  }

  const sent = await gmailFetch(connection, "/messages/send", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input.threadId ? { raw, threadId: input.threadId } : { raw }),
  });
  const full = await gmailFetch(connection, `/messages/${sent.id}?format=metadata&metadataHeaders=Message-Id`);
  return headerValue(full?.payload?.headers ?? [], "Message-Id") ?? sent.id;
}

/** Gmail push needs a Google Cloud Pub/Sub topic that grants gmail-api-push@system.gserviceaccount.com publish rights — see the wrap-up notes. Falls back to polling until that's set up. */
export async function watchMailbox(connection: MailboxConnection, topicName: string) {
  return gmailFetch(connection, "/watch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ topicName, labelIds: ["INBOX"] }) });
}

export type NormalizedEvent = {
  id: string;
  subject: string | null;
  attendeeEmails: string[];
  start: Date;
  end: Date;
};

export type UpcomingCalendarEvent = {
  id: string;
  subject: string | null;
  attendeeEmails: string[];
  start: Date;
  end: Date;
  htmlLink: string | null;
};

/**
 * Round 11 Pack B item 1's "Your week" box needs a plain, fresh time-range
 * read (today through the next few days), not the delta/sync-token scheme
 * listCalendarEventsDelta uses to keep the Activity-log sync cheap — that
 * one only returns what changed since the stored cursor, which is the
 * wrong shape for "what's actually on the calendar right now".
 */
export async function listUpcomingCalendarEvents(connection: MailboxConnection, range: { timeMin: Date; timeMax: Date }): Promise<UpcomingCalendarEvent[]> {
  const events: UpcomingCalendarEvent[] = [];
  let url = `${CALENDAR_BASE}/events?timeMin=${range.timeMin.toISOString()}&timeMax=${range.timeMax.toISOString()}&singleEvents=true&orderBy=startTime`;

  for (let i = 0; i < 10; i++) {
    const json = await gmailFetch(connection, url);
    for (const e of json.items ?? []) {
      if (!e.start?.dateTime || !e.end?.dateTime) continue; // skip all-day events, no useful meeting time
      if (e.status === "cancelled") continue;
      events.push({
        id: e.id,
        subject: e.summary ?? null,
        attendeeEmails: (e.attendees ?? []).map((a: { email: string }) => a.email.toLowerCase()),
        start: new Date(e.start.dateTime),
        end: new Date(e.end.dateTime),
        htmlLink: e.htmlLink ?? null,
      });
    }
    if (json.nextPageToken) {
      url = `${CALENDAR_BASE}/events?pageToken=${json.nextPageToken}`;
      continue;
    }
    break;
  }

  return events;
}

export async function listCalendarEventsDelta(connection: MailboxConnection): Promise<{ events: NormalizedEvent[]; nextCursor: string }> {
  let url = connection.calendarSyncCursor
    ? `${CALENDAR_BASE}/events?syncToken=${connection.calendarSyncCursor}`
    : `${CALENDAR_BASE}/events?timeMin=${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}&timeMax=${new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString()}`;
  const events: NormalizedEvent[] = [];
  let nextCursor = connection.calendarSyncCursor ?? "";

  for (let i = 0; i < 20; i++) {
    let json;
    try {
      json = await gmailFetch(connection, url);
    } catch {
      // syncToken expired — restart from a fresh window rather than failing.
      json = await gmailFetch(
        connection,
        `${CALENDAR_BASE}/events?timeMin=${new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()}&timeMax=${new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString()}`,
      );
    }
    for (const e of json.items ?? []) {
      if (!e.start?.dateTime || !e.end?.dateTime) continue; // skip all-day events, no useful meeting time
      events.push({
        id: e.id,
        subject: e.summary ?? null,
        attendeeEmails: (e.attendees ?? []).map((a: { email: string }) => a.email.toLowerCase()),
        start: new Date(e.start.dateTime),
        end: new Date(e.end.dateTime),
      });
    }
    if (json.nextPageToken) {
      url = `${CALENDAR_BASE}/events?pageToken=${json.nextPageToken}`;
      continue;
    }
    nextCursor = json.nextSyncToken ?? nextCursor;
    break;
  }

  return { events, nextCursor };
}
