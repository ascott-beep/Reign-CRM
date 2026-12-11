"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { label } from "@/lib/labels";
import { createTaskPopupAction } from "./actions";

const TYPES = ["CALL", "EMAIL", "MEETING", "FOLLOW_UP", "RESEARCH"];

const TYPE_TEMPLATES: Record<string, (name: string) => string> = {
  CALL: (n) => `Call ${n}`,
  EMAIL: (n) => `Email ${n}`,
  MEETING: (n) => `Meeting ${n}`,
  FOLLOW_UP: (n) => `Follow up with ${n}`,
  RESEARCH: (n) => `Research ${n}`,
};

function titleFor(type: string, contactName?: string, orgName?: string): string {
  const name = type === "RESEARCH" ? (orgName ?? contactName) : (contactName ?? orgName);
  if (!name) return "";
  return TYPE_TEMPLATES[type]?.(name) ?? "";
}

export type LinkContext = {
  organizationId?: string;
  personId?: string;
  opportunityId?: string;
  mandateId?: string;
  candidateProcessId?: string;
  intelligenceItemId?: string;
};

/**
 * C5: the pop-up a record's "Add task" opens. Title pre-fills from the type
 * and the record's own contact/organisation name ("Call Grace Ferreira",
 * "Research Meritas Health Diagnostics") until the user edits it by hand.
 */
export function TaskForm({
  open,
  onClose,
  onDone,
  users,
  currentUserId,
  linkContext,
  linkLabel,
  titleContactName,
  titleOrgName,
}: {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  linkContext: LinkContext;
  linkLabel: string;
  titleContactName?: string;
  titleOrgName?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[560px]">
        <DialogHeader>
          <DialogTitle>New task</DialogTitle>
        </DialogHeader>
        {/* Conditionally rendered so every open starts a fresh instance -- a
            plain reset-on-prop-change effect can't cleanly reset the type,
            title and "has the user edited the title" state together. */}
        {open ? (
          <TaskFormBody
            users={users}
            currentUserId={currentUserId}
            linkContext={linkContext}
            linkLabel={linkLabel}
            titleContactName={titleContactName}
            titleOrgName={titleOrgName}
            onCancel={onClose}
            onDone={onDone}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function TaskFormBody({
  users,
  currentUserId,
  linkContext,
  linkLabel,
  titleContactName,
  titleOrgName,
  onCancel,
  onDone,
}: {
  users: { id: string; firstName: string; lastName: string }[];
  currentUserId: string;
  linkContext: LinkContext;
  linkLabel: string;
  titleContactName?: string;
  titleOrgName?: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState("CALL");
  const [title, setTitle] = useState(() => titleFor("CALL", titleContactName, titleOrgName));
  const [titleTouched, setTitleTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function handleTypeChange(next: string) {
    setType(next);
    if (!titleTouched) setTitle(titleFor(next, titleContactName, titleOrgName));
  }

  async function handleSubmit(formData: FormData) {
    setError(null);
    setPending(true);
    try {
      await createTaskPopupAction(formData);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to create task.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form action={handleSubmit} className="flex flex-col gap-4 py-1">
      {linkContext.organizationId ? <input type="hidden" name="organizationId" value={linkContext.organizationId} /> : null}
      {linkContext.personId ? <input type="hidden" name="personId" value={linkContext.personId} /> : null}
      {linkContext.opportunityId ? <input type="hidden" name="opportunityId" value={linkContext.opportunityId} /> : null}
      {linkContext.mandateId ? <input type="hidden" name="mandateId" value={linkContext.mandateId} /> : null}
      {linkContext.candidateProcessId ? <input type="hidden" name="candidateProcessId" value={linkContext.candidateProcessId} /> : null}
      {linkContext.intelligenceItemId ? <input type="hidden" name="intelligenceItemId" value={linkContext.intelligenceItemId} /> : null}

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="type">Type</Label>
          <Select name="type" value={type} onValueChange={handleTypeChange}>
            <SelectTrigger id="type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TYPES.map((t) => (
                <SelectItem key={t} value={t}>
                  {label(t)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="dueDate">Due</Label>
          <DateMenu id="dueDate" name="dueDate" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          name="title"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            setTitleTouched(true);
          }}
          required
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" name="description" placeholder="Optional" className="min-h-[88px]" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="assignedUserId">Owner</Label>
          <Select name="assignedUserId" defaultValue={currentUserId}>
            <SelectTrigger id="assignedUserId">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {users.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.firstName} {u.lastName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label>Linked to</Label>
          <p className="flex h-10 items-center text-sm text-[var(--color-ink)]">{linkLabel}</p>
        </div>
      </div>

      {error ? <p className="text-sm text-[var(--color-status-danger-ink)]">{error}</p> : null}

      <DialogFooter>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Add task"}
        </Button>
      </DialogFooter>
    </form>
  );
}
