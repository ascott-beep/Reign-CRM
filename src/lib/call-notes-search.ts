import "server-only";
import { prisma } from "@/lib/prisma";

/**
 * Round 8 Part E: full-text search over `Activity.searchVector` (summary +
 * transcript text, see the migration) using `plainto_tsquery` -- parameter-
 * bound throughout, never string-interpolated, per the brief's "real
 * security requirement, not a nice-to-have".
 */
export async function searchTranscriptActivityIds(workspaceId: string, query: string, limit = 50): Promise<string[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Activity"
    WHERE "workspaceId" = ${workspaceId}
      AND "searchVector" @@ plainto_tsquery('english', ${trimmed})
    ORDER BY "occurredAt" DESC
    LIMIT ${limit}
  `;
  return rows.map((r) => r.id);
}
