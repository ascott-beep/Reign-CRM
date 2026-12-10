"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, MoreHorizontal } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorBanner } from "@/components/ui/form-error-banner";
import { useToast } from "@/components/shell/toast-provider";
import {
  setUserActiveAction,
  resendInviteAction,
  cancelInviteAction,
  sendPasswordResetToUserAction,
  reassignOpenWorkAction,
  updateUserAction,
  getFreshInviteLinkAction,
} from "./actions";

type OtherUser = { id: string; firstName: string; lastName: string };

/** Round 4 screen 35 (R4SetUsers) — role moved to its own inline select (see UserRoleSelect); this "⋯" menu now only holds the less frequent actions. */
export function UserRowMenu({
  userId,
  firstName,
  lastName,
  email,
  active,
  isSelf,
  hasPassword,
  otherActiveUsers,
}: {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  active: boolean;
  isSelf: boolean;
  hasPassword: boolean;
  otherActiveUsers: OtherUser[];
}) {
  const [, startTransition] = useTransition();
  const [menuOpen, setMenuOpen] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [editNameOpen, setEditNameOpen] = useState(false);
  const [copyLinkUrl, setCopyLinkUrl] = useState<string | null>(null);
  const { showToast } = useToast();

  /**
   * Round 11 A8 fix -- preventDefault (to stop Radix auto-closing the menu
   * before the deferred setTimeout ran) left the DropdownMenu's own open
   * state true while a dialog opened on top of it, and the two portals'
   * stacking order put the still-open menu ON TOP of the dialog, silently
   * swallowing clicks meant for it ("nothing happens, menu stays open").
   * Closing the menu here, in the same handler, instead of leaving Radix to
   * do it implicitly, is what every item below now does before opening
   * anything else.
   */
  function openAfterMenuCloses(action: () => void) {
    setMenuOpen(false);
    setTimeout(action, 0);
  }

  async function openCopyInviteLink() {
    try {
      const url = await getFreshInviteLinkAction(userId);
      setCopyLinkUrl(url);
    } catch (e) {
      showToast({ kind: "error", title: e instanceof Error ? e.message : "Could not get an invite link." });
    }
  }

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="User actions"
          className="flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--color-ink2)] hover:bg-[var(--color-canvas)]"
        >
          <MoreHorizontal className="h-[18px] w-[18px]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            openAfterMenuCloses(() => setEditNameOpen(true));
          }}
        >
          Edit
        </DropdownMenuItem>
        {!hasPassword ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => startTransition(() => resendInviteAction(userId))}>Resend invite</DropdownMenuItem>
            <DropdownMenuItem
              onSelect={(e) => {
                e.preventDefault();
                openAfterMenuCloses(openCopyInviteLink);
              }}
            >
              Copy invite link
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => startTransition(() => cancelInviteAction(userId))} className="text-[var(--color-warn)]">
              Cancel invite
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => startTransition(() => sendPasswordResetToUserAction(userId))}>Send password reset</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              disabled={isSelf && active}
              onSelect={() => startTransition(() => setUserActiveAction(userId, !active))}
              className={active ? "text-[var(--color-warn)]" : undefined}
            >
              {active ? "Deactivate" : "Reactivate"}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={otherActiveUsers.length === 0}
              onSelect={(e) => {
                e.preventDefault();
                openAfterMenuCloses(() => setReassignOpen(true));
              }}
            >
              Reassign open work
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
      <EditUserDialog userId={userId} firstName={firstName} lastName={lastName} email={email} open={editNameOpen} onClose={() => setEditNameOpen(false)} />
      <ReassignWorkDialog userId={userId} open={reassignOpen} onOpenChange={setReassignOpen} otherActiveUsers={otherActiveUsers} />
      <CopyInviteLinkDialog url={copyLinkUrl} onClose={() => setCopyLinkUrl(null)} />
    </DropdownMenu>
  );
}

/**
 * Round 11 A8 fix — a toast fired from inside a closing dropdown menu gave
 * no confirmation (the clipboard write can lose the document focus it
 * needs, right as the menu's own close animation runs). Same proven pattern
 * as the "Invite created" dialog (settings-dialogs.tsx): the link sits in a
 * selectable field either way, and "Copy link" turns into "Copied" for 2
 * seconds, so there's always a visible result, clipboard access or not.
 */
function CopyInviteLinkDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);

  async function copyLink() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked -- the link is still selectable in the field above.
    }
  }

  return (
    <Dialog
      open={Boolean(url)}
      onOpenChange={(v) => {
        if (!v) {
          setCopied(false);
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite link</DialogTitle>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Input readOnly value={url ?? ""} onFocus={(e) => e.currentTarget.select()} />
          <Button type="button" variant="secondary" onClick={copyLink}>
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" /> Copy link
              </>
            )}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Round 6 U2 — "Admins can't change another user's name in Users," extended in Round 10 item 9b to email too (My profile shows email read-only, "ask an admin"). Same try/catch + FormErrorBanner pattern as every other small save dialog on this branch (e.g. CandidateProfileDialog). */
function EditUserDialog({
  userId,
  firstName,
  lastName,
  email,
  open,
  onClose,
}: {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  open: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(formData: FormData) {
    setPending(true);
    setError(null);
    try {
      await updateUserAction(userId, formData);
      onClose();
      // Same gap as U1's fix on My profile: revalidatePath alone doesn't update
      // this already-rendered list, and when this is a self-edit, the session
      // cookie unstable_update just set isn't visible to the sidebar until a
      // fresh request reads it either -- router.refresh() covers both.
      router.refresh();
      showToast({ kind: "success", title: "Saved" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong saving this. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit user</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4">
          <FormErrorBanner message={error ?? undefined} />
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editFirstName">First name</Label>
              <Input id="editFirstName" name="firstName" defaultValue={firstName} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="editLastName">Last name</Label>
              <Input id="editLastName" name="lastName" defaultValue={lastName} required />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="editEmail">Email</Label>
            <Input id="editEmail" name="email" type="email" defaultValue={email} required />
          </div>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ReassignWorkDialog({
  userId,
  open,
  onOpenChange,
  otherActiveUsers,
}: {
  userId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  otherActiveUsers: OtherUser[];
}) {
  const [targetId, setTargetId] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  function close(open: boolean) {
    onOpenChange(open);
    if (!open) {
      setTargetId("");
      setResult(null);
    }
  }

  async function handleReassign() {
    if (!targetId) return;
    setPending(true);
    const counts = await reassignOpenWorkAction(userId, targetId);
    const total = counts.opportunities + counts.mandates + counts.tasks + counts.candidateProcesses;
    setResult(total === 0 ? "Nothing open to reassign, this person has no open work." : `Reassigned ${total} open item${total === 1 ? "" : "s"}.`);
    setPending(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reassign open work</DialogTitle>
        </DialogHeader>
        {result ? (
          <>
            <p className="text-sm text-[var(--color-ink2)]">{result}</p>
            <DialogFooter>
              <Button onClick={() => close(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <p className="text-sm text-[var(--color-ink2)]">
              Moves every open opportunity, mandate, task and candidate process this person owns onto someone else. Closed and archived work stays as it is.
            </p>
            <Select value={targetId} onValueChange={setTargetId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a person" />
              </SelectTrigger>
              <SelectContent>
                {otherActiveUsers.map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.firstName} {u.lastName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DialogFooter>
              <Button disabled={!targetId || pending} onClick={handleReassign}>
                {pending ? "Reassigning…" : "Reassign"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
