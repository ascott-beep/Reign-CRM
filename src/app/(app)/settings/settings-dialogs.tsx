"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Plus, Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/components/shell/toast-provider";
import { label } from "@/lib/labels";
import { createLookupItemAction, createTagAction, createCustomFieldAction, inviteUserAction, type SettingsFormState, type LookupKind } from "./actions";

function SubmitButton({ text }: { text: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : text}
    </Button>
  );
}

const INVITE_ROLES = [
  { value: "ADMIN", label: "Admin", description: "Full access, including settings, deleting records and managing users." },
  { value: "STANDARD", label: "Consultant", description: "Can create and edit records. Can't change workspace settings." },
  { value: "READ_ONLY", label: "Read only", description: "Can view everything but can't make changes." },
] as const;

/**
 * d13 — invites a user by email instead of setting a temporary password.
 *
 * Round 6 U3: this used to say "Invite sent" unconditionally, even in dev
 * where no RESEND_API_KEY is set and no email actually goes out. inviteUserAction
 * now reports back whether sending really happened (emailSent) -- when it
 * didn't, the dialog stays open on a result view with the real invite link
 * to copy instead of auto-closing on a false "sent" claim.
 */
export function InviteUserDialog() {
  const [open, setOpen] = useState(false);
  // Remounts the form/result content fresh each time the dialog opens, so a
  // "copy the link" result from a previous invite can't linger into the next one.
  const [instanceKey, setInstanceKey] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (v) setInstanceKey((k) => k + 1);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4" /> Invite user
        </Button>
      </DialogTrigger>
      <InviteUserDialogContent key={instanceKey} onDone={() => setOpen(false)} />
    </Dialog>
  );
}

function InviteUserDialogContent({ onDone }: { onDone: () => void }) {
  const { showToast } = useToast();
  const [role, setRole] = useState<string>("STANDARD");
  const [state, formAction] = useActionState<SettingsFormState, FormData>(inviteUserAction, {});
  const [copied, setCopied] = useState(false);
  const handledSentRef = useRef(false);
  const errors = state.errors ?? {};

  useEffect(() => {
    if (state.success && state.emailSent && !handledSentRef.current) {
      handledSentRef.current = true;
      showToast({ kind: "success", title: "Invite sent" });
      onDone();
    }
  }, [state, onDone, showToast]);

  async function copyLink() {
    if (!state.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(state.inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be blocked (e.g. no secure context) -- the link is still selectable in the field above.
    }
  }

  if (state.success && !state.emailSent) {
    return (
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite created</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-[var(--color-ink2)]">Email isn&apos;t set up yet, copy the invite link.</p>
        <div className="flex items-center gap-2">
          <Input readOnly value={state.inviteUrl ?? ""} onFocus={(e) => e.currentTarget.select()} />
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
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </DialogContent>
    );
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Invite a user</DialogTitle>
      </DialogHeader>
      <form action={formAction} className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="firstName">First name</Label>
            <Input id="firstName" name="firstName" required />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="lastName">Last name</Label>
            <Input id="lastName" name="lastName" required />
          </div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="email">Work email</Label>
          <Input id="email" name="email" type="email" required />
          <p className="text-xs text-[var(--color-ink-subtle)]">We&apos;ll email them a link to set a password. It lasts 7 days.</p>
          {errors.email ? <p className="text-xs text-[var(--color-status-danger-ink)]">{errors.email[0]}</p> : null}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Role</Label>
          <input type="hidden" name="role" value={role} />
          <div className="flex flex-col gap-2">
            {INVITE_ROLES.map((r) => (
              <label
                key={r.value}
                className={`flex cursor-pointer flex-col gap-0.5 rounded-md border px-3 py-2.5 text-sm transition-colors ${
                  role === r.value
                    ? "border-[var(--color-accent)] bg-[var(--color-canvas)]"
                    : "border-[var(--color-border-strong)]"
                }`}
              >
                <span className="flex items-center gap-2 font-medium text-[var(--color-ink)]">
                  <input type="radio" name="roleRadio" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} className="h-3.5 w-3.5" />
                  {r.label}
                </span>
                <span className="pl-5 text-xs text-[var(--color-ink-subtle)]">{r.description}</span>
              </label>
            ))}
          </div>
        </div>
        <DialogFooter>
          <SubmitButton text="Send invite" />
        </DialogFooter>
      </form>
    </DialogContent>
  );
}

export function CreateLookupItemDialog({ kind, label: dialogLabel }: { kind: LookupKind; label: string }) {
  const [open, setOpen] = useState(false);

  async function handleSubmit(formData: FormData) {
    await createLookupItemAction(kind, formData);
    setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <Plus className="h-3.5 w-3.5" /> Add {dialogLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {dialogLabel}</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4">
          <Input name="name" required autoFocus />
          <DialogFooter>
            <Button type="submit">Add</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CreateTagDialog() {
  const [open, setOpen] = useState(false);
  async function handleSubmit(formData: FormData) {
    await createTagAction(formData);
    setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <Plus className="h-3.5 w-3.5" /> Add tag
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add tag</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4">
          <Input name="name" required />
          <Select name="colorToken" defaultValue="neutral">
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["neutral", "success", "warning", "danger", "info", "accent"].map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button type="submit">Add tag</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const CUSTOM_FIELD_TYPES = ["TEXT", "LONG_TEXT", "NUMBER", "CURRENCY", "DATE", "BOOLEAN", "SINGLE_SELECT", "MULTI_SELECT", "URL"];
const CUSTOM_FIELD_ENTITIES = ["ORGANIZATION", "PERSON", "CANDIDATE_PROFILE", "OPPORTUNITY", "MANDATE"];

export function CreateCustomFieldDialog() {
  const [open, setOpen] = useState(false);
  async function handleSubmit(formData: FormData) {
    await createCustomFieldAction(formData);
    setOpen(false);
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <Plus className="h-3.5 w-3.5" /> Add custom field
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add custom field</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4">
          <Input name="label" required />
          <div className="grid grid-cols-2 gap-4">
            <Select name="entityType" defaultValue="ORGANIZATION">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_FIELD_ENTITIES.map((e) => (
                  <SelectItem key={e} value={e}>
                    {label(e)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select name="fieldType" defaultValue="TEXT">
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CUSTOM_FIELD_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {label(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="submit">Add field</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
