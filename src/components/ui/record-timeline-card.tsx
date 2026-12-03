"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, Users as MeetingIcon, SquareCheck, Mail, PenLine } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { DateMenu } from "@/components/ui/date-menu";
import { TimeField } from "@/components/ui/time-field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { HistoryWithFilters } from "@/components/ui/history-filters";
import { AddCallNotesDialog } from "@/app/(app)/call-notes/add-call-notes-dialog";
import { submitComposerAction, submitComposerNoteAction, type ComposerKind, type ComposerLinkContext } from "@/app/(app)/activities/composer-actions";
import type { PersonOption } from "@/app/(app)/call-notes/with-picker";
import type { RecordContextInput } from "@/app/(app)/call-notes/actions";
import type { TimelineItem } from "@/lib/timeline";

/**
 * Round 9 R9OppRecord/R9MandateTimeline: one Timeline card -- log buttons,
 * filter chips and history together, replacing the old big inline composer
 * (Activity/Note/Email/File tabs, meeting fields, "Already happened" tick).
 * Each log button opens its own small pop-up instead. Shared by the
 * opportunity and mandate records; organisations and client-contact people
 * use the same filter-chips-plus-history half of this (via HistoryWithFilters
 * directly) with their own "Add call notes" trigger in the page header.
 */

function dateOnly(d: Date) {
  return d.toISOString().slice(0, 10);
}
function timeOnly(d: Date) {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
function isPastMoment(dateStr: string, timeStr: string) {
  return new Date(`${dateStr}T${timeStr || "00:00"}`).getTime() < Date.now();
}

type Props = {
  linkContext: ComposerLinkContext;
  currentUserId: string;
  /** The record's contacts, and on mandates its candidates — the "With" picker. */
  people: { id: string; name: string }[];
  callNotesContext: RecordContextInput;
  callNotesWithPeopleDefault: PersonOption[];
  callNotesAllPeople: PersonOption[];
  callNotesAiConfigured: boolean;
  items: TimelineItem[];
  emptyLabel: string;
};

export function RecordTimelineCard({
  linkContext,
  currentUserId,
  people,
  callNotesContext,
  callNotesWithPeopleDefault,
  callNotesAllPeople,
  callNotesAiConfigured,
  items,
  emptyLabel,
}: Props) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4 pt-4">
        <div className="flex flex-wrap gap-2">
          <AddCallNotesDialog
            recordContext={callNotesContext}
            withPeopleDefault={callNotesWithPeopleDefault}
            allPeople={callNotesAllPeople}
            aiConfigured={callNotesAiConfigured}
            trigger={
              <button type="button" className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--color-line)] px-2.5 text-[12.5px] text-[var(--color-ink2)]">
                <Phone className="h-4 w-4" />
                Call notes
              </button>
            }
          />
          <EmailLogButton linkContext={linkContext} currentUserId={currentUserId} people={people} />
          <MeetingLogButton linkContext={linkContext} currentUserId={currentUserId} people={people} />
          <NoteLogButton linkContext={linkContext} currentUserId={currentUserId} />
          <TaskLogButton linkContext={linkContext} currentUserId={currentUserId} people={people} />
        </div>
        <HistoryWithFilters items={items} emptyLabel={emptyLabel} />
      </CardContent>
    </Card>
  );
}

function LogTriggerButton({ icon: Icon, label: text }: { icon: typeof Phone; label: string }) {
  return (
    <button type="button" className="flex h-8 items-center gap-1.5 rounded-md border border-[var(--color-line)] px-2.5 text-[12.5px] text-[var(--color-ink2)]">
      <Icon className="h-4 w-4" />
      {text}
    </button>
  );
}

function WithField({ people, value, onChange }: { people: { id: string; name: string }[]; value: string; onChange: (v: string) => void }) {
  if (people.length === 0) return null;
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="With">
        <SelectValue placeholder="With…" />
      </SelectTrigger>
      <SelectContent>
        {people.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function QuickDateRow({ when, onChange }: { when: string; onChange: (date: string) => void }) {
  const [pickingDate, setPickingDate] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button type="button" variant={when === dateOnly(new Date()) && !pickingDate ? "default" : "secondary"} className="h-8 px-2.5 text-xs" onClick={() => { onChange(dateOnly(new Date())); setPickingDate(false); }}>
        Today
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="h-8 px-2.5 text-xs"
        onClick={() => {
          const d = new Date();
          d.setDate(d.getDate() + 1);
          onChange(dateOnly(d));
          setPickingDate(false);
        }}
      >
        Tomorrow
      </Button>
      <Button type="button" variant="secondary" className="h-8 px-2.5 text-xs" onClick={() => setPickingDate(true)}>
        Pick a date
      </Button>
      {pickingDate ? <DateMenu value={when} onChange={onChange} className="h-8 w-36 text-xs" /> : null}
    </div>
  );
}

function useSaveActivity(linkContext: ComposerLinkContext, currentUserId: string) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function save(input: {
    kind: ComposerKind;
    markAsDone: boolean;
    subject: string;
    when: string;
    durationMinutes?: number;
    notes?: string;
    personId?: string | null;
  }) {
    setPending(true);
    try {
      await submitComposerAction({ ...input, assignedUserId: currentUserId, link: linkContext });
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return { save, pending };
}

function EmailLogButton({ linkContext, currentUserId, people }: { linkContext: ComposerLinkContext; currentUserId: string; people: { id: string; name: string }[] }) {
  const { save, pending } = useSaveActivity(linkContext, currentUserId);
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState(people[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  const [notes, setNotes] = useState("");

  const withName = people.find((p) => p.id === personId)?.name ?? "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <LogTriggerButton icon={Mail} label="Email" />
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <WithField people={people} value={personId} onChange={setPersonId} />
        <Input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <Textarea placeholder="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex justify-end">
          <Button
            disabled={pending}
            onClick={async () => {
              await save({
                kind: "EMAIL",
                markAsDone: true,
                subject: subject || `Email ${withName}`.trim(),
                when: new Date().toISOString().slice(0, 16),
                notes: notes || undefined,
                personId: personId || null,
              });
              setSubject("");
              setNotes("");
              setOpen(false);
            }}
          >
            {pending ? "Saving…" : "Save"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function MeetingLogButton({ linkContext, currentUserId, people }: { linkContext: ComposerLinkContext; currentUserId: string; people: { id: string; name: string }[] }) {
  const { save, pending } = useSaveActivity(linkContext, currentUserId);
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState(people[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  const [when, setWhen] = useState(() => dateOnly(new Date()));
  const [whenTime, setWhenTime] = useState(() => timeOnly(new Date()));
  const [duration, setDuration] = useState("");
  const [notes, setNotes] = useState("");
  const [happened, setHappened] = useState(false);

  const withName = people.find((p) => p.id === personId)?.name ?? "";

  function applyWhen(nextWhen: string, nextTime: string) {
    setWhen(nextWhen);
    setWhenTime(nextTime);
    setHappened(isPastMoment(nextWhen, nextTime));
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <LogTriggerButton icon={MeetingIcon} label="Meeting" />
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <WithField people={people} value={personId} onChange={setPersonId} />
        <Input placeholder="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <QuickDateRow when={when} onChange={(d) => applyWhen(d, whenTime)} />
        <div className="flex items-center gap-2">
          <TimeField value={whenTime} onChange={(t) => applyWhen(when, t)} className="h-8 w-24 text-xs" aria-label="Time" />
          <Input type="number" min={0} value={duration} onChange={(e) => setDuration(e.target.value)} className="h-8 flex-1 text-xs" aria-label="Duration in minutes" placeholder="Minutes" />
        </div>
        <Textarea placeholder="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={happened} onCheckedChange={(v) => setHappened(v === true)} />
          Already happened, log it as done
        </label>
        <div className="flex justify-end">
          <Button
            disabled={pending}
            onClick={async () => {
              await save({
                kind: "MEETING",
                markAsDone: happened,
                subject: subject || `Meeting ${withName}`.trim(),
                when: `${when}T${whenTime}`,
                durationMinutes: duration ? Number(duration) : undefined,
                notes: notes || undefined,
                personId: personId || null,
              });
              setSubject("");
              setNotes("");
              setDuration("");
              setOpen(false);
            }}
          >
            {pending ? "Saving…" : happened ? "Log meeting" : "Schedule meeting"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function TaskLogButton({ linkContext, currentUserId, people }: { linkContext: ComposerLinkContext; currentUserId: string; people: { id: string; name: string }[] }) {
  const { save, pending } = useSaveActivity(linkContext, currentUserId);
  const [open, setOpen] = useState(false);
  const [personId, setPersonId] = useState(people[0]?.id ?? "");
  const [subject, setSubject] = useState("");
  const [when, setWhen] = useState(() => dateOnly(new Date()));
  const [whenTime, setWhenTime] = useState(() => timeOnly(new Date()));
  const [notes, setNotes] = useState("");

  const withName = people.find((p) => p.id === personId)?.name ?? "";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <LogTriggerButton icon={SquareCheck} label="Task" />
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <WithField people={people} value={personId} onChange={setPersonId} />
        <Input placeholder="Task title" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <QuickDateRow when={when} onChange={setWhen} />
        <TimeField value={whenTime} onChange={setWhenTime} className="h-8 w-24 text-xs" aria-label="Time" />
        <Textarea placeholder="Notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        <div className="flex justify-end">
          <Button
            disabled={pending || !subject.trim()}
            onClick={async () => {
              await save({
                kind: "TASK",
                markAsDone: false,
                subject: subject || `Task: ${withName}`.trim(),
                when: `${when}T${whenTime}`,
                notes: notes || undefined,
                personId: personId || null,
              });
              setSubject("");
              setNotes("");
              setOpen(false);
            }}
          >
            {pending ? "Saving…" : "Add task"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function NoteLogButton({ linkContext, currentUserId }: { linkContext: ComposerLinkContext; currentUserId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [noteText, setNoteText] = useState("");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <LogTriggerButton icon={PenLine} label="Note" />
        </div>
      </PopoverTrigger>
      <PopoverContent align="start" className="flex w-80 flex-col gap-3">
        <Textarea placeholder="Write a note…" rows={3} value={noteText} onChange={(e) => setNoteText(e.target.value)} autoFocus />
        <div className="flex justify-end">
          <Button
            disabled={pending || !noteText.trim()}
            onClick={async () => {
              setPending(true);
              try {
                await submitComposerNoteAction({ notes: noteText, assignedUserId: currentUserId, link: linkContext });
                setNoteText("");
                setOpen(false);
                router.refresh();
              } finally {
                setPending(false);
              }
            }}
          >
            {pending ? "Saving…" : "Save note"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
