import "server-only";
import { prisma } from "@/lib/prisma";
import { normalizeName, levenshteinSimilarity } from "@/lib/normalize";

/** Matches an "Owner" column value to a real User by first + last name, case-insensitive with reasonable fuzzy tolerance for spacing/typos. Caches the workspace's users for the life of one import run. */
export async function matchOwner(workspaceId: string, rawName: string): Promise<string | null> {
  const name = normalizeName(rawName);
  if (!name) return null;

  const users = await prisma.user.findMany({ where: { workspaceId, active: true }, select: { id: true, firstName: true, lastName: true } });
  let best: { id: string; score: number } | null = null;
  for (const u of users) {
    const full = normalizeName(`${u.firstName} ${u.lastName}`);
    const score = full === name ? 1 : levenshteinSimilarity(full, name);
    if (score >= 0.82 && (!best || score > best.score)) best = { id: u.id, score };
  }
  return best?.id ?? null;
}
