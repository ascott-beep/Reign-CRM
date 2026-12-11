"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, Paperclip, FileText, Mail } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { TagBox } from "@/components/ui/tag-box";
import { EmailComposeBody, formatFileSize } from "@/components/ui/record-timeline-card";
import { cn } from "@/lib/utils";
import { formatEmailListDate, formatDateTimeComma } from "@/lib/datetime";
import type { ComposerLinkContext } from "@/app/(app)/activities/composer-actions";
import { getThreadMessagesAction, sendThreadReplyAction, type ThreadMessageView } from "@/app/(app)/activities/email-thread-actions";

export type EmailThreadRowData = {
  threadKey: string;
  externalThreadId: string | null;
  ownerUserId: string;
  latestActivityId: string;
  latestExternalMessageId: string | null;
  latestAt: Date;
  messageCount: number;
  fileCount: number;
  participantNames: string[];
  subject: string | null;
  previewText: string | null;
  latestSenderInitials: string;
  latestSenderIsCurrentUser: boolean;
  private: boolean;
  redactedName: string | null;
  canOpen: boolean;
  activityIds: string[];
};

type Props = {
  threads: EmailThreadRowData[];
  linkContext: ComposerLinkContext;
  emailPeople: { id: string; name: string; email: string | null }[];
  fromEmail: string | null;
  mailboxConnected: boolean;
  /** E6: the thread to auto-open and scroll into view, from a Timeline item's "Open email" link. */
  defaultOpenThreadKey?: string;
};

const PAGE_SIZE = 25;

function countLabel(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}

export function EmailsTab({ threads, linkContext, emailPeople, fromEmail, mailboxConnected, defaultOpenThreadKey }: Props) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const [openThreadKeys, setOpenThreadKeys] = useState<Set<string>>(() => new Set(defaultOpenThreadKey ? [defaultOpenThreadKey] : []));
  const [composeOpen, setComposeOpen] = useState(false);
  const router = useRouter();
  const scrolledRef = useRef(false);

  useEffect(() => {
    if (!defaultOpenThreadKey || scrolledRef.current) return;
    scrolledRef.current = true;
    const el = document.getElementById(`thread-${defaultOpenThreadKey}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [defaultOpenThreadKey]);

  function toggleThread(key: string) {
    setOpenThreadKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const visible = threads.slice(0, shown);

  return (
    <Card>
      <CardContent className="flex flex-col gap-0 pt-4">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-3.5">
          <h3 className="flex items-baseline gap-1.5 text-sm font-semibold">
            Emails
            <span className="text-[13px] font-normal text-[var(--color-ink-subtle)]">{threads.length}</span>
          </h3>
          <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
            <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
              <Mail className="h-4 w-4" />
              New email
            </Button>
            <DialogContent className="max-w-[680px]">
              <DialogHeader>
                <DialogTitle>New email</DialogTitle>
              </DialogHeader>
              {composeOpen ? (
                <EmailComposeBody
                  linkContext={linkContext}
                  fromEmail={fromEmail}
                  people={emailPeople}
                  onCancel={() => setComposeOpen(false)}
                  onSent={() => {
                    setComposeOpen(false);
                    router.refresh();
                  }}
                />
              ) : null}
            </DialogContent>
          </Dialog>
        </div>

        {threads.length === 0 ? (
          <div className="flex flex-col items-start gap-3 py-8">
            <p className="text-sm text-[var(--color-ink-subtle)]">
              {mailboxConnected ? (
                "No emails yet"
              ) : (
                <>
                  Connect Gmail to see emails here --{" "}
                  <a href="/settings/connections" className="text-[var(--color-accent)] underline-offset-2 hover:underline">
                    Settings, Connections
                  </a>
                </>
              )}
            </p>
            {mailboxConnected ? (
              <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
                <Mail className="h-4 w-4" />
                New email
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col">
            {visible.map((thread) => (
              <div key={thread.threadKey} id={`thread-${thread.threadKey}`} className="border-b border-[var(--color-line)] py-[18px] last:border-b-0">
                <ThreadRow
                  thread={thread}
                  open={openThreadKeys.has(thread.threadKey)}
                  onToggle={() => toggleThread(thread.threadKey)}
                  linkContext={linkContext}
                  fromEmail={fromEmail}
                />
              </div>
            ))}
            {threads.length > shown ? (
              <button
                type="button"
                onClick={() => setShown((v) => v + PAGE_SIZE)}
                className="self-start pt-3.5 text-[13px] text-[var(--color-ink2)] hover:text-[var(--color-ink)]"
              >
                Show more
              </button>
            ) : null}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Initials({ initials, highlight }: { initials: string; highlight: boolean }) {
  return (
    <span
      className={cn(
        "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[12.5px] font-medium",
        highlight ? "bg-[var(--color-ink)] text-white" : "bg-[var(--color-status-neutral-bg)] text-[var(--color-ink-subtle)]",
      )}
    >
      {initials}
    </span>
  );
}

function ThreadRow({
  thread,
  open,
  onToggle,
  linkContext,
  fromEmail,
}: {
  thread: EmailThreadRowData;
  open: boolean;
  onToggle: () => void;
  linkContext: ComposerLinkContext;
  fromEmail: string | null;
}) {
  if (thread.redactedName) {
    return (
      <div className="flex items-center gap-3">
        <Initials initials="?" highlight={false} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[var(--color-ink)]">Email with {thread.redactedName}</p>
        </div>
        <span className="shrink-0 text-[12.5px] text-[var(--color-ink-subtle)]">{formatEmailListDate(thread.latestAt)}</span>
      </div>
    );
  }

  const metaParts = [thread.participantNames.join(", "), countLabel(thread.messageCount, "message"), thread.fileCount > 0 ? countLabel(thread.fileCount, "file") : null].filter(Boolean);

  return (
    <div>
      <div
        role={thread.canOpen ? "button" : undefined}
        tabIndex={thread.canOpen ? 0 : undefined}
        onClick={thread.canOpen ? onToggle : undefined}
        onKeyDown={thread.canOpen ? (e) => (e.key === "Enter" || e.key === " " ? onToggle() : undefined) : undefined}
        className={cn("flex items-start gap-3", thread.canOpen && "cursor-pointer")}
      >
        <Initials initials={thread.latestSenderInitials} highlight={thread.latestSenderIsCurrentUser} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="truncate text-sm font-medium text-[var(--color-ink)]">{thread.subject || "(no subject)"}</p>
            <span className="shrink-0 text-[12.5px] text-[var(--color-ink-subtle)]">{formatEmailListDate(thread.latestAt)}</span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[var(--color-ink-subtle)]">
            {metaParts.map((part, i) => (
              <span key={i}>
                {i > 0 ? " · " : ""}
                {i === metaParts.length - 1 && thread.fileCount > 0 ? (
                  <span className="inline-flex items-center gap-1">
                    <Paperclip className="inline h-3 w-3" />
                    {part}
                  </span>
                ) : (
                  part
                )}
              </span>
            ))}
          </p>
          {!open && thread.previewText ? <p className="mt-1 whitespace-pre-wrap break-words text-[13.5px] leading-[21px] text-[#36485c]">{thread.previewText}</p> : null}
        </div>
        {thread.canOpen ? (
          open ? (
            <ChevronUp className="mt-1 h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
          ) : (
            <ChevronDown className="mt-1 h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
          )
        ) : (
          <span className="mt-1 h-4 w-4 shrink-0" />
        )}
      </div>

      {open ? (
        <div className="mt-3 pl-[46px]">
          <OpenThread thread={thread} linkContext={linkContext} fromEmail={fromEmail} />
        </div>
      ) : null}
    </div>
  );
}

function OpenThread({
  thread,
  linkContext,
  fromEmail,
}: {
  thread: EmailThreadRowData;
  linkContext: ComposerLinkContext;
  fromEmail: string | null;
}) {
  const [state, setState] = useState<{ status: "loading" } | { status: "error" } | { status: "ready"; messages: ThreadMessageView[] }>({ status: "loading" });
  const [openMessageIds, setOpenMessageIds] = useState<Set<string>>(new Set());
  const [replyMode, setReplyMode] = useState<"reply" | "replyAll" | "forward" | null>(null);

  async function load() {
    const result = await getThreadMessagesAction({ ownerUserId: thread.ownerUserId, externalThreadId: thread.externalThreadId, fallbackActivityId: thread.latestActivityId });
    if ("error" in result) {
      setState({ status: "error" });
      return;
    }
    setState({ status: "ready", messages: result.messages });
    setOpenMessageIds(new Set(result.messages.filter((m, i) => i === result.messages.length - 1 || !m.seenInAtlas).map((m) => m.id)));
  }

  function retry() {
    setState({ status: "loading" });
    load();
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the thread's messages always need a live fetch on open, not state derived from props/other state
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thread.threadKey]);

  if (state.status === "loading") {
    return <p className="text-[13px] text-[var(--color-ink-subtle)]">Loading messages...</p>;
  }
  if (state.status === "error") {
    return (
      <p className="text-[13px] text-[var(--color-status-danger-ink)]">
        Could not load this thread.{" "}
        <button type="button" onClick={retry} className="underline-offset-2 hover:underline">
          Try again
        </button>
      </p>
    );
  }

  const { messages } = state;
  const lastMessage = messages[messages.length - 1];
  const canReply = thread.canOpen && Boolean(thread.externalThreadId) && Boolean(lastMessage);

  function toggleMessage(id: string) {
    setOpenMessageIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {messages.map((message) => (
        <MessageRow key={message.id} message={message} ownerUserId={thread.ownerUserId} open={openMessageIds.has(message.id)} onToggle={() => toggleMessage(message.id)} />
      ))}

      {replyMode && lastMessage ? (
        <ReplyBox
          mode={replyMode}
          thread={thread}
          lastMessage={lastMessage}
          linkContext={linkContext}
          fromEmail={fromEmail}
          onDone={(sent) => {
            setReplyMode(null);
            if (sent) load();
          }}
        />
      ) : (
        <div className="flex items-center justify-between pt-1">
          <div className="flex gap-2">
            <Button type="button" variant="secondary" size="sm" disabled={!canReply} onClick={() => setReplyMode("reply")}>
              Reply
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={!canReply} onClick={() => setReplyMode("replyAll")}>
              Reply all
            </Button>
            <Button type="button" variant="secondary" size="sm" disabled={!canReply} onClick={() => setReplyMode("forward")}>
              Forward
            </Button>
          </div>
          {lastMessage?.messageId ? (
            <a
              href={`https://mail.google.com/mail/u/0/#search/rfc822msgid:${encodeURIComponent(lastMessage.messageId)}`}
              target="_blank"
              rel="noreferrer"
              className="text-[12.5px] text-[var(--color-ai-icon)] underline-offset-2 hover:underline"
            >
              Open in Gmail
            </a>
          ) : null}
        </div>
      )}
    </div>
  );
}

function AttachmentChip({ ownerUserId, gmailMessageId, filename, mimeType, sizeBytes, attachmentId }: { ownerUserId: string; gmailMessageId: string; filename: string; mimeType: string; sizeBytes: number; attachmentId: string }) {
  const href = `/api/email-attachments/download?${new URLSearchParams({ owner: ownerUserId, message: gmailMessageId, attachment: attachmentId, filename, mime: mimeType })}`;
  return (
    <a href={href} className="flex h-8 items-center gap-2 rounded-md bg-[var(--color-chip)] px-2.5 text-[12.5px] text-[var(--color-ink)] hover:opacity-80">
      <FileText className="h-3.5 w-3.5 shrink-0" />
      {filename}
      <span className="text-[var(--color-ink-subtle)]">{formatFileSize(sizeBytes)}</span>
    </a>
  );
}

function MessageRow({ message, ownerUserId, open, onToggle }: { message: ThreadMessageView; ownerUserId: string; open: boolean; onToggle: () => void }) {
  const displayName = message.fromName || message.fromAddress || "Unknown sender";
  const initials =
    displayName
      .split(" ")
      .map((p) => p[0])
      .filter(Boolean)
      .slice(0, 2)
      .join("")
      .toUpperCase() || "?";

  if (!open) {
    return (
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 py-[12px] text-left">
        <Initials initials={initials} highlight={message.isOwnAccount} />
        <span className="min-w-0 flex-1 truncate text-sm text-[var(--color-ink)]">{displayName}</span>
        <span className="shrink-0 text-[12.5px] text-[var(--color-ink-subtle)]">{formatDateTimeComma(message.date)}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 py-2">
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 text-left">
        <Initials initials={initials} highlight={message.isOwnAccount} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-[var(--color-ink)]">
            {displayName}
            {message.fromAddress ? <span className="ml-1.5 font-normal text-[var(--color-ink-subtle)]">{message.fromAddress}</span> : null}
          </p>
          {message.to.length ? <p className="truncate text-[12.5px] text-[var(--color-ink-subtle)]">to {message.to.join(", ")}</p> : null}
        </div>
        <span className="shrink-0 text-[12.5px] text-[var(--color-ink-subtle)]">{formatDateTimeComma(message.date)}</span>
        <ChevronUp className="h-4 w-4 shrink-0 text-[var(--color-ink-subtle)]" />
      </button>
      <p className="whitespace-pre-wrap break-words pl-11 text-[13.5px] leading-[22px] text-[var(--color-ink)]">{message.bodyText}</p>
      {message.attachments.length ? (
        <div className="flex flex-wrap gap-2 pl-11">
          {message.attachments.map((a) => (
            <AttachmentChip key={a.attachmentId} ownerUserId={ownerUserId} gmailMessageId={message.id} filename={a.filename} mimeType={a.mimeType} sizeBytes={a.sizeBytes} attachmentId={a.attachmentId} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function withPrefix(subject: string | null, prefix: string): string {
  const base = subject ?? "";
  return base.toLowerCase().startsWith(prefix.toLowerCase()) ? base : `${prefix}${base}`;
}

function ReplyBox({
  mode,
  thread,
  lastMessage,
  linkContext,
  fromEmail,
  onDone,
}: {
  mode: "reply" | "replyAll" | "forward";
  thread: EmailThreadRowData;
  lastMessage: ThreadMessageView;
  linkContext: ComposerLinkContext;
  fromEmail: string | null;
  onDone: (sent: boolean) => void;
}) {
  const defaults = useMemo(() => {
    const selfAddress = fromEmail?.toLowerCase() ?? "";
    if (mode === "forward") {
      const header = `\n\n---------- Forwarded message ----------\nFrom: ${lastMessage.fromName ?? lastMessage.fromAddress ?? ""}\nDate: ${formatDateTimeComma(lastMessage.date)}\nSubject: ${lastMessage.subject ?? ""}\nTo: ${lastMessage.to.join(", ")}\n\n${lastMessage.bodyText}`;
      return { to: [] as string[], cc: [] as string[], subject: withPrefix(lastMessage.subject ?? thread.subject, "Fwd: "), body: header };
    }
    if (mode === "replyAll") {
      const everyone = new Set<string>();
      [lastMessage.fromAddress, ...lastMessage.to].forEach((a) => a && a.toLowerCase() !== selfAddress && everyone.add(a));
      return { to: [...everyone], cc: [] as string[], subject: withPrefix(lastMessage.subject ?? thread.subject, "Re: "), body: "" };
    }
    const to = lastMessage.fromAddress && lastMessage.fromAddress.toLowerCase() !== selfAddress ? [lastMessage.fromAddress] : lastMessage.to.filter((a) => a.toLowerCase() !== selfAddress);
    return { to, cc: [] as string[], subject: withPrefix(lastMessage.subject ?? thread.subject, "Re: "), body: "" };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const [to, setTo] = useState<string[]>(defaults.to);
  const [showCc, setShowCc] = useState(defaults.cc.length > 0);
  const [showBcc, setShowBcc] = useState(false);
  const [cc, setCc] = useState<string[]>(defaults.cc);
  const [bcc, setBcc] = useState<string[]>([]);
  const [body, setBody] = useState(defaults.body);
  const [files, setFiles] = useState<File[]>([]);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function tryDiscard() {
    if (to.length === 0 && cc.length === 0 && bcc.length === 0 && !body.trim() && files.length === 0) {
      onDone(false);
    } else {
      setConfirmingDiscard(true);
    }
  }

  async function handleSend() {
    if (!thread.externalThreadId) return;
    setError(null);
    setPending(true);
    try {
      await sendThreadReplyAction({
        link: linkContext,
        ownerUserId: thread.ownerUserId,
        externalThreadId: thread.externalThreadId,
        inReplyToMessageId: lastMessage.messageId,
        to,
        cc,
        bcc,
        subject: defaults.subject,
        body,
        attachments: files,
        forwardAttachments: mode === "forward" ? lastMessage.attachments.map((a) => ({ gmailMessageId: lastMessage.id, attachmentId: a.attachmentId, filename: a.filename, mimeType: a.mimeType })) : undefined,
      });
      onDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send that email.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col rounded-md border border-[var(--color-line)]">
      <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-3 py-2.5">
        <span className="w-16 shrink-0 text-sm text-[var(--color-ink-subtle)]">Reply to</span>
        <div className="min-w-0 flex-1">
          <TagBox options={[]} value={to} onChange={setTo} allowCustom placeholder="" autoFocus={mode === "forward"} />
        </div>
        <div className="flex shrink-0 gap-2 text-sm text-[var(--color-ink-subtle)]">
          {!showCc ? (
            <button type="button" onClick={() => setShowCc(true)} className="hover:text-[var(--color-ink)] hover:underline">
              Cc
            </button>
          ) : null}
          {!showBcc ? (
            <button type="button" onClick={() => setShowBcc(true)} className="hover:text-[var(--color-ink)] hover:underline">
              Bcc
            </button>
          ) : null}
        </div>
      </div>

      {showCc ? (
        <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-3 py-2.5">
          <span className="w-16 shrink-0 text-sm text-[var(--color-ink-subtle)]">Cc</span>
          <div className="min-w-0 flex-1">
            <TagBox options={[]} value={cc} onChange={setCc} allowCustom placeholder="" autoFocus />
          </div>
        </div>
      ) : null}
      {showBcc ? (
        <div className="flex items-center gap-3 border-b border-[var(--color-line)] px-3 py-2.5">
          <span className="w-16 shrink-0 text-sm text-[var(--color-ink-subtle)]">Bcc</span>
          <div className="min-w-0 flex-1">
            <TagBox options={[]} value={bcc} onChange={setBcc} allowCustom placeholder="" autoFocus />
          </div>
        </div>
      ) : null}

      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write your message" className="min-h-[140px] resize-none border-none px-3 py-3 text-[13.5px] shadow-none focus-visible:ring-0" />

      {files.length > 0 ? (
        <div className="flex flex-wrap gap-2 px-3 pb-2">
          {files.map((f) => (
            <span key={f.name} className="flex h-8 items-center gap-2 rounded-md bg-[var(--color-chip)] px-2.5 text-[12.5px] text-[var(--color-ink)]">
              {f.name}
              <span className="text-[var(--color-ink-subtle)]">{formatFileSize(f.size)}</span>
            </span>
          ))}
        </div>
      ) : null}

      {error ? <p className="px-3 pb-2 text-sm text-[var(--color-status-danger-ink)]">{error}</p> : null}

      <div className="flex items-center justify-between border-t border-[var(--color-line)] px-3 py-2.5">
        <label className="flex cursor-pointer items-center gap-1.5 text-sm text-[var(--color-ink2)] hover:text-[var(--color-ink)]">
          <Paperclip className="h-4 w-4" />
          Attach file
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              setFiles((prev) => [...prev, ...Array.from(e.target.files ?? [])]);
              e.target.value = "";
            }}
          />
        </label>
        <div className="flex gap-2">
          <Button type="button" variant="secondary" onClick={tryDiscard}>
            Discard
          </Button>
          <Button type="button" disabled={pending || to.length === 0} onClick={handleSend}>
            {pending ? "Sending..." : "Send"}
          </Button>
        </div>
      </div>

      <Dialog open={confirmingDiscard} onOpenChange={setConfirmingDiscard}>
        <DialogContent className="max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Discard this reply?</DialogTitle>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setConfirmingDiscard(false)}>
              Keep writing
            </Button>
            <Button type="button" variant="destructive" onClick={() => onDone(false)}>
              Discard
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
