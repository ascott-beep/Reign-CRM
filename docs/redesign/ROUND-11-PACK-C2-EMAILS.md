# Round 11, Pack C2: Emails on records (Adam's item 81)

Start from main (Pack C is merged). Branch round-11c2. One pull request. Do not merge; Adam approves merges. Only work in ascott-beep/Reign-CRM.
The preview uses its own Neon branch. Never change production data by hand. Every data change is a Prisma migration that is safe on live data by itself, or code that repairs data as it is read. No one-off scripts.

Design (build exactly; names and text in it are placeholders, use real data): docs/redesign/screens/round11/R11Emails.png
Reply box: docs/redesign/screens/round11/R11EmailReplyBox.png. Use only the reply box at the bottom of it; the separate thread screen above it was replaced by R11Emails.png and must not be built.
The compose pop-up from Pack C (R11EmailCompose.png) is reused for New email and stays as built.

Before you report back, check every "Done when" line yourself and report each with what you saw. Claude checks the preview in the browser with Adam signed in; if you cannot reach the preview, test locally and say so.

## Rules
- Same Round 11 rules as Pack C: no coloured states, no dots, no "…" truncation anywhere (text wraps), plain English, no dashes in visible text, ordinal dates from src/lib/datetime.ts, nothing that is not in the design, dark mode correct.
- Privacy: an email marked private shows to other users as "Email with <name>" only, as today. A user can only open the full text of, reply to or forward a thread that came from their own connected mailbox. Threads from a colleague's mailbox show the summary row only, with no expand arrow.

## E1. Where it appears
An Emails tab on every person, organisation, opportunity and mandate record, placed straight after Timeline (opportunity: Timeline, Emails, Documents; mandate: Overview, Candidates, Timeline, Emails, Interviews, Offer, Fees, Documents; person and organisation: straight after their timeline tab). Files: the four [id]/page.tsx record pages and their tab components.
Which emails: every synced or sent email linked to that record (the same links the timeline uses today). An organisation shows emails with all its people; a mandate or opportunity shows emails linked to it or to its client contacts.

## E2. Data (one migration, additive)
- Activity gets externalThreadId String? (the provider's thread id) with an index on (workspaceId, externalThreadId).
- New model EmailAttachment { id, activityId, filename, mimeType, sizeBytes Int, providerAttachmentId String, createdAt } for attachment details only. File contents are never stored; they are fetched from the provider when opened.
- Sync (src/lib/mailbox-sync.ts, src/lib/gmail-client.ts): save threadId and the attachment list (name, type, size, attachment id) for every message from now on.
- Existing emails without a thread id: fill it in as they are read (when an Emails tab loads, look up the missing thread ids from Gmail for the emails on that page and save them). No script. Until filled, an email shows as its own one-message thread.

## E3. The list (R11Emails.png)
1. Card header: "Emails" with the thread count in grey beside it; "New email" button on the right (opens the Pack C compose pop-up with the record's contact in To). A 1px line under the header.
2. One row per thread, newest first by latest message. Row: 32px initials circle of the latest sender (navy with white initials when it is the signed-in user, grey otherwise); subject (14px medium); meta line in 12.5px grey: people in the thread, then " · 4 messages", then " · 2 files" with a paperclip when there are attachments; then the latest message's opening text (13.5px, 21px line height, #36485c) prefixed "Grace: " or "You: ", the first two sentences in full, never cut mid-word; date on the right (Today, 11:42 / Mon 7th Dec / 24th Nov); a chevron on the far right. 18px above and below each row, 1px line between rows.
3. 25 threads, then "Show more".
4. Empty: "No emails yet" with New email. No mailbox connected: "Connect Gmail to see emails here" with a link to Settings, Connections.

## E4. Expand and collapse
1. Clicking a thread row (anywhere except a link) opens it in place inside the list. Clicking the open thread's header closes it. Several threads can be open at once. The chevron points down when closed, up when open. All chevrons sit on one right edge.
2. Opening a thread loads its messages live from the provider (Gmail threads.get with format=full), so the full bodies and attachments are always current. Show a quiet loading line while it loads. If it fails: "Could not load this thread" with Try again.
3. Inside an open thread the preview line hides and the messages appear, indented to line up with the subject (46px). Oldest first.
4. Each message opens and closes too. Older messages start closed; the newest message, and any message the user has not yet seen in Atlas, start open. Closed message: initials, name, date, chevron (one 12px padded row). Open message: initials, name with email address in grey, "to" line, date, chevron up; then the body (13.5px, 22px line height, quoted earlier replies hidden); then attachments as file chips (file icon, name, size; clicking downloads it through Atlas from the provider).
5. Under the last message: Reply, Reply all, Forward on the left; "Open in Gmail" in Atlas blue on the right (opens the thread in Gmail for the right account).

## E5. Reply, Reply all, Forward
1. Clicking one opens the reply box in place of the three buttons, as drawn in R11EmailReplyBox.png: "Reply to" with recipient chips (Reply: the last sender; Reply all: everyone except the user; Forward: empty and focused), "Cc Bcc" on the right, the message box, then Attach file on the left and Discard and Send on the right.
2. Send goes through the user's own Gmail as a reply in the same thread (threadId plus In-Reply-To and References headers), so it shows in Gmail's conversation. Forward includes the original message and its attachments.
3. After sending, the new message appears at the bottom of the open thread straight away, and on the record's Timeline as one item, exactly as Pack C emails do.
4. Discard asks nothing if the box is empty; otherwise "Discard this reply?" with Discard and Keep writing.

## E6. Timeline link
"Open email" on a timeline email item switches to the Emails tab with that thread open and scrolled into view.

## Done when
- On the preview, signed in as Adam, the Emails tab shows real Gmail threads on a person and on an organisation, newest first, matching R11Emails.png (report what you checked).
- A thread opens and closes in place; messages open and close; the newest is open by default; chevrons line up on one right edge (report the x positions).
- An attachment downloads.
- Reply sends from Adam's Gmail into the same Gmail conversation, and appears in the thread and on the Timeline at once.
- "Open email" on the Timeline opens the right thread in the Emails tab.
- A private email from another user's mailbox shows only "Email with <name>" and cannot be opened.
- Existing emails gain their thread id when viewed, with no script run.
