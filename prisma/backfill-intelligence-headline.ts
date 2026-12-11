/**
 * One-time backfill, Round 11 Pack B fix (headline rewrite).
 *
 * The first version of the "signal title is a headline" fix (and its own
 * migration, 20261211035641_intelligence_item_short_headline) cut a
 * signal's title at a flat 12 words, which sliced mid-sentence (Adam's
 * example: "...private markets build-out. These"). Both that migration and
 * the sweep code it matched left the full original text sitting in
 * `details`, ahead of any "Likely role: ..." suffix -- so every row this
 * needs to fix can be found and re-derived from its own `details` without
 * any other source of truth:
 *
 * A row needs fixing when its `details` begins with its current `title`
 * followed by more text -- that's exactly the shape left behind by the
 * flat word-count cut (whether applied by the SQL migration above, for a
 * signal that pre-dated the headline convention entirely, or by the first
 * JS fix's own shortHeadline(), for one the sweep saved in between the two
 * fix commits). A title that isn't a literal prefix of its own details is
 * left alone -- that's an intentionally short, hand-written title, not a
 * mechanical cut, and this must never touch those.
 *
 * Self-contained (its own PrismaClient, not the app's src/lib/prisma.ts
 * singleton) so it can run as a bare tsx script, following the existing
 * prisma/backfill-next-task.ts pattern. Re-running it is safe and a no-op
 * once every row is fixed, since a corrected title is no longer a literal
 * prefix of its own details' full text.
 */
import { PrismaClient } from "@prisma/client";
import { firstSentenceHeadline } from "../src/lib/intelligence-signal";
import { generateHeadline } from "../src/lib/intelligence-claude-provider";

const prisma = new PrismaClient();

const LIKELY_ROLE_SEPARATOR = "\n\nLikely role: ";
function summaryFromDetails(details: string | null | undefined): string {
  return (details ?? "").split(LIKELY_ROLE_SEPARATOR)[0]!.trim();
}

async function main() {
  const candidates = await prisma.intelligenceItem.findMany({
    where: { title: { not: "" } },
    select: { id: true, title: true, details: true },
  });

  const needsFixing = candidates.filter((item) => {
    const fullSummary = summaryFromDetails(item.details);
    return fullSummary.length > item.title.length && fullSummary.startsWith(item.title);
  });

  console.log(`Found ${needsFixing.length} signal(s) with a mid-sentence-cut title out of ${candidates.length} total.`);

  let fixed = 0;
  for (const item of needsFixing) {
    const fullSummary = summaryFromDetails(item.details);
    const headline = firstSentenceHeadline(fullSummary) ?? (await generateHeadline(fullSummary));
    if (headline === item.title) continue;
    await prisma.intelligenceItem.update({ where: { id: item.id }, data: { title: headline } });
    console.log(`  ${item.id}: "${item.title}" -> "${headline}"`);
    fixed += 1;
  }

  console.log(`Backfill complete, ${fixed} title(s) rewritten.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
