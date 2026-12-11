"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, PermissionError } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { extractTextFromFile, looksLikePreparedSummary, TranscriptExtractionError } from "@/lib/call-transcript-text";
import { findPersonDuplicates } from "@/lib/duplicates";
import { readCallTranscript } from "@/lib/call-transcript-ai";
import {
  buildCandidateUpdateSuggestions,
  buildTaskSuggestions,
  buildCandidateProcessStageSuggestion,
  matchUserByName,
  type SuggestionRow,
} from "@/lib/call-notes-suggestions";

export type BatchRow = {
  id: string;
  filename: string;
  status: "READING" | "READY" | "SAVED";
  matchedPersonId: string | null;
  matchedPersonName: string | null;
  matchedOrgName: string | null;
  updatesCount: number;
  tasksCount: number;
};

function toRow(d: { id: string; sourceFilename: string | null; status: string; personId: string | null; suggestionsJson: string | null }, personName: string | null, orgName: string | null): BatchRow {
  const rows = d.suggestionsJson ? (JSON.parse(d.suggestionsJson) as SuggestionRow[]) : [];
  return {
    id: d.id,
    filename: d.sourceFilename ?? "Call",
    status: d.status as BatchRow["status"],
    matchedPersonId: d.personId,
    matchedPersonName: personName,
    matchedOrgName: orgName,
    updatesCount: rows.filter((r) => r.group === "update" || r.group === "brief").length,
    tasksCount: rows.filter((r) => r.group === "task").length,
  };
}

/** Round 8 Part E "Call notes" batch page: creates one draft per dropped file, extracting its text up front (cheap, local) -- AI reading happens afterwards per draft, see processDraftAction. */
export async function createDraftsFromFilesAction(formData: FormData): Promise<{ rows: BatchRow[]; errors: string[] }> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const files = formData.getAll("files").filter((f): f is File => f instanceof File);
  const errors: string[] = [];
  const created: { id: string; sourceFilename: string | null; status: string; personId: string | null; suggestionsJson: string | null }[] = [];

  for (const file of files) {
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const text = await extractTextFromFile({ buffer, mimeType: file.type, filename: file.name });
      if (!text.trim()) {
        errors.push(`"${file.name}" doesn't seem to have any text in it.`);
        continue;
      }
      const draft = await prisma.callNoteDraft.create({
        data: {
          workspaceId: user.workspaceId,
          createdById: user.id,
          status: isAiConfigured() ? "READING" : "READY",
          sourceFilename: file.name,
          transcriptText: text,
          withPersonIds: [],
        },
      });
      created.push(draft);
    } catch (e) {
      errors.push(e instanceof TranscriptExtractionError ? e.message : `Could not read "${file.name}".`);
    }
  }

  revalidatePath("/call-notes");
  return { rows: created.map((d) => toRow(d, null, null)), errors };
}

async function matchMentionedPerson(workspaceId: string, mentioned: { name: string; email: string | null }[]): Promise<{ id: string; firstName: string; lastName: string } | null> {
  for (const m of mentioned) {
    const [firstName, ...rest] = m.name.trim().split(/\s+/);
    const lastName = rest.join(" ");
    if (!firstName || !lastName) continue;
    const matches = await findPersonDuplicates(workspaceId, { firstName, lastName, primaryEmail: m.email });
    const best = matches[0];
    if (best && best.score >= 0.9) return best;
  }
  return null;
}

/** Runs the AI read for one batch row (brief: statuses "Reading…", "Review", "Saved") -- a no-op (never called) when there's no AI key, since the batch page degrades to filename + a required picker + plain Save instead (see item 6 of the brief). */
export async function processDraftAction(draftId: string): Promise<BatchRow> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  if (!isAiConfigured()) throw new Error("AI is not configured for this workspace yet.");

  const draft = await prisma.callNoteDraft.findFirstOrThrow({ where: { id: draftId, workspaceId: user.workspaceId } });
  const skipSummary = looksLikePreparedSummary(draft.transcriptText);
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { id: user.workspaceId }, select: { defaultCurrency: true } });
  const read = await readCallTranscript({
    transcriptText: draft.transcriptText,
    kind: "candidate",
    recordLabel: "this call",
    consultantName: `${user.firstName} ${user.lastName}`,
    occurredAtIso: draft.occurredAt.toISOString(),
    // Who the call is with isn't known until the AI reads it (mentionedPeople,
    // just below), so there's no specific candidate record's currency to match
    // yet -- the workspace's own is the best available for the summary prose.
    summaryCurrency: workspace.defaultCurrency,
    skipSummary,
  });

  const matched = await matchMentionedPerson(user.workspaceId, read.mentionedPeople);
  const rows: SuggestionRow[] = [];
  let orgName: string | null = null;

  if (matched) {
    const profile = await prisma.candidateProfile.findUnique({ where: { personId: matched.id } });
    if (read.candidateUpdates) {
      rows.push(
        ...buildCandidateUpdateSuggestions(
          {
            noticePeriodValue: profile?.noticePeriodValue ?? null,
            noticePeriodUnit: profile?.noticePeriodUnit ?? null,
            currentBaseAmount: profile?.currentBaseAmount ?? null,
            currentBaseCurrency: profile?.currentBaseCurrency ?? null,
            currentBonusPercentage: profile?.currentBonusPercentage ?? null,
            equityType: profile?.equityType ?? null,
            preferredCountries: profile?.preferredCountries ?? [],
          },
          read.candidateUpdates,
          workspace.defaultCurrency,
        ),
      );
    }
    const process = await prisma.candidateProcess.findFirst({
      where: { candidatePersonId: matched.id, stage: { notIn: ["REJECTED", "WITHDRAWN", "PLACED"] } },
      include: { mandate: { include: { hiringOrganization: true } } },
      orderBy: { stageEnteredAt: "desc" },
    });
    orgName = process?.mandate.hiringOrganization.name ?? null;
    const stageRow = buildCandidateProcessStageSuggestion(process ? { id: process.id, stage: process.stage, mandateTitle: process.mandate.title, orgName: process.mandate.hiringOrganization.name } : null, read.stageMove);
    if (stageRow) rows.push(stageRow);
  }

  const users = await prisma.user.findMany({ where: { workspaceId: user.workspaceId }, select: { id: true, firstName: true, lastName: true } });
  const taskRows = buildTaskSuggestions(read.tasks).map((r, i) => ({ ...r, meta: { ...r.meta, ownerUserId: matchUserByName(users, read.tasks[i]?.ownerName) ?? user.id } }));
  rows.push(...taskRows);

  const updated = await prisma.callNoteDraft.update({
    where: { id: draft.id },
    data: {
      status: "READY",
      personId: matched?.id ?? null,
      withPersonIds: matched ? [matched.id] : [],
      // Pack C review round 2 (item A): never substitute the raw pasted text for the AI's own summary -- see call-transcript-ai.ts.
      summaryJson: JSON.stringify(read.summary),
      suggestionsJson: JSON.stringify(rows),
      isPreparedSummary: skipSummary,
    },
  });

  revalidatePath("/call-notes");
  return toRow(updated, matched ? `${matched.firstName} ${matched.lastName}` : null, orgName);
}

/** Without an AI key (or when auto-match found nobody): the batch page's "Who was the call with?" picker. */
export async function setDraftPersonAction(draftId: string, personId: string): Promise<BatchRow> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();
  const person = await prisma.person.findFirstOrThrow({ where: { id: personId, workspaceId: user.workspaceId } });
  const updated = await prisma.callNoteDraft.update({
    where: { id: draftId },
    data: { personId, withPersonIds: [personId], status: "READY", summaryJson: JSON.stringify({ whatWasDiscussed: "", situationSections: [], nextSteps: [] }) },
  });
  revalidatePath("/call-notes");
  return toRow(updated, `${person.firstName} ${person.lastName}`, null);
}

export async function listOpenCallNoteDraftsCount(workspaceId: string): Promise<number> {
  return prisma.callNoteDraft.count({ where: { workspaceId, status: { not: "SAVED" } } });
}

/** Without an AI key: the batch page degrades to filename + a required "Who was the call with?" picker + a plain Save (brief item 6) -- straight to a plain CALL activity, same as the single-dialog "Save" path, no Review page. */
export async function saveDraftWithoutAiAction(draftId: string): Promise<BatchRow> {
  const user = await requireUser();
  if (!canMutate(user.role)) throw new PermissionError();

  const draft = await prisma.callNoteDraft.findFirstOrThrow({ where: { id: draftId, workspaceId: user.workspaceId } });
  if (!draft.personId) throw new Error("Pick who the call was with first.");
  if (draft.status === "SAVED") throw new Error("Already saved.");

  const { saveCallAndApply } = await import("./apply");
  const { activityId } = await saveCallAndApply({
    user,
    withPersonIds: [draft.personId],
    occurredAt: draft.occurredAt,
    transcriptText: draft.transcriptText,
    recordContext: { personId: draft.personId },
    summaryForActivity: draft.transcriptText,
    rows: [],
  });

  const updated = await prisma.callNoteDraft.update({ where: { id: draft.id }, data: { status: "SAVED", savedActivityId: activityId } });
  const person = await prisma.person.findUnique({ where: { id: draft.personId }, select: { firstName: true, lastName: true } });
  revalidatePath("/call-notes");
  revalidatePath(`/people/${draft.personId}`);
  return toRow(updated, person ? `${person.firstName} ${person.lastName}` : null, null);
}
