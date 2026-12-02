"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser, canMutate, canUploadDocuments, PermissionError } from "@/lib/permissions";
import { isAiConfigured } from "@/lib/ai-config";
import { extractCvFields, deriveNameFromFilename } from "@/lib/cv-extraction";
import { findPersonDuplicates } from "@/lib/duplicates";
import { uploadCvAnywhereAction } from "./[id]/cv-actions";

export type AddFromCvMatch = { id: string; name: string };
export type AddFromCvAnalysis = {
  name: string;
  role: string | null;
  email: string | null;
  matches: AddFromCvMatch[];
  aiUsed: boolean;
};

/**
 * Round 8 Part D "Add from CVs" -- one row per uploaded file. With the AI
 * key, extracts name/role/email with the same CV-extraction helper the
 * candidate record's "Details from CV" uses; without it (or for a
 * non-PDF file), falls back to "take the name from the file name" per the
 * brief. Either way, matching against an existing person reuses
 * findPersonDuplicates rather than new matching logic.
 */
export async function analyzeAddFromCvFileAction(formData: FormData): Promise<AddFromCvAnalysis> {
  const user = await requireUser();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new Error("Select a file.");

  let name = "";
  let role: string | null = null;
  let email: string | null = null;
  let aiUsed = false;

  if (isAiConfigured() && file.type === "application/pdf") {
    try {
      const buffer = Buffer.from(await file.arrayBuffer());
      const extracted = await extractCvFields({ buffer, mimeType: file.type, filename: file.name });
      name = extracted.fullName ?? "";
      role = extracted.currentRole;
      email = extracted.email;
      aiUsed = true;
    } catch {
      // Falls back to the filename below -- a failed AI call on one file in a
      // batch shouldn't block the rest of the dialog; there's nothing to toast
      // yet since nothing has been saved.
      name = deriveNameFromFilename(file.name);
    }
  } else {
    name = deriveNameFromFilename(file.name);
  }

  let matches: AddFromCvMatch[] = [];
  if (name.trim()) {
    const [firstName, ...rest] = name.trim().split(" ");
    const lastName = rest.join(" ");
    const found = await findPersonDuplicates(user.workspaceId, { firstName: firstName ?? name, lastName, primaryEmail: email });
    matches = found.map((f) => ({ id: f.id, name: `${f.firstName} ${f.lastName}` }));
  }

  return { name, role, email, matches, aiUsed };
}

export type AddFromCvRowMeta = { action: "new" | "skip" | { addToPersonId: string }; name: string };

/**
 * Processes the dialog's "Save N": one Person created (or linked to) per
 * row, with its file attached as that candidate's CV via the same
 * version-aware upload the candidate record's own CV uploads use.
 */
export async function saveAddFromCvsAction(formData: FormData): Promise<{ created: number }> {
  const user = await requireUser();
  if (!canMutate(user.role) || !canUploadDocuments(user.role)) throw new PermissionError();

  const metaRaw = formData.get("meta");
  if (typeof metaRaw !== "string") throw new Error("Missing row data.");
  const meta = JSON.parse(metaRaw) as AddFromCvRowMeta[];

  let created = 0;
  for (let i = 0; i < meta.length; i++) {
    const row = meta[i]!;
    if (row.action === "skip") continue;

    const file = formData.get(`file_${i}`);
    if (!(file instanceof File) || file.size === 0) continue;

    if (row.action === "new") {
      const trimmed = row.name.trim();
      if (!trimmed) continue;
      const [firstName, ...rest] = trimmed.split(" ");
      const lastName = rest.join(" ") || "";
      const person = await prisma.person.create({
        data: {
          workspaceId: user.workspaceId,
          firstName: firstName ?? trimmed,
          lastName,
          personTypes: ["CANDIDATE"],
          personCategory: "CANDIDATE",
          createdById: user.id,
          relationshipOwnerId: user.id,
        },
      });
      await uploadCvAnywhereAction(person.id, file);
      created += 1;
    } else {
      await uploadCvAnywhereAction(row.action.addToPersonId, file);
      created += 1;
    }
  }

  revalidatePath("/people");
  return { created };
}
