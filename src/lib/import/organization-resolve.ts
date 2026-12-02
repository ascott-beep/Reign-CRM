import "server-only";
import { prisma } from "@/lib/prisma";
import { normalizeName } from "@/lib/normalize";
import { findOrganizationDuplicates } from "@/lib/duplicates";

const MATCH_THRESHOLD = 0.85;

/** Read-only lookup used while building the Step 3 preview -- never creates anything. */
export async function findOrganizationMatch(workspaceId: string, name: string): Promise<{ id: string; name: string } | null> {
  const trimmed = name.trim();
  if (!trimmed) return null;
  const matches = await findOrganizationDuplicates(workspaceId, { name: trimmed });
  const best = matches[0];
  return best && best.score >= MATCH_THRESHOLD ? { id: best.id, name: best.name } : null;
}

/**
 * Round 8 Part C "Create any organisations that are missing and link them."
 * Used only while the import is actually running (not for preview): finds
 * an existing organisation that matches by name, or creates a bare one
 * (type OTHER_COMPANY, status RESEARCH) so the referencing row can link to
 * it. Reuses the same duplicate matching as the create/edit form instead
 * of a separate lookup.
 */
export async function resolveOrCreateOrganization(
  workspaceId: string,
  userId: string,
  name: string,
): Promise<{ id: string; created: boolean }> {
  const trimmed = name.trim();
  const match = await findOrganizationMatch(workspaceId, trimmed);
  if (match) return { id: match.id, created: false };

  const created = await prisma.organization.create({
    data: {
      workspaceId,
      name: trimmed,
      normalizedName: normalizeName(trimmed),
      type: "OTHER_COMPANY",
      status: "RESEARCH",
      source: "Import",
      createdById: userId,
    },
  });
  return { id: created.id, created: true };
}
