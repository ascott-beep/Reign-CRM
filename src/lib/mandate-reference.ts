import "server-only";
import { prisma } from "@/lib/prisma";

type MandateReferenceClient = { mandate: Pick<typeof prisma.mandate, "findFirst"> };

/**
 * Generates the next human-readable mandate reference, e.g. R-2026-0005.
 *
 * Round 11 Pack C (C13): Convert to mandates creates several mandates in one request, so the
 * caller can pass the open `tx` here instead of the default `prisma` -- a later call within the
 * same transaction then sees the mandate(s) the earlier call(s) just created (same Postgres
 * session, so its own uncommitted writes are visible to it), rather than racing to the same
 * "last" reference and generating a duplicate.
 */
export async function generateMandateReference(workspaceId: string, client: MandateReferenceClient = prisma): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `R-${year}-`;
  const last = await client.mandate.findFirst({
    where: { workspaceId, reference: { startsWith: prefix } },
    orderBy: { reference: "desc" },
    select: { reference: true },
  });
  const lastNumber = last ? Number(last.reference.slice(prefix.length)) : 0;
  const next = (Number.isFinite(lastNumber) ? lastNumber : 0) + 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}
