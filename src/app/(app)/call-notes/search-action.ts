"use server";

import { requireUser } from "@/lib/permissions";
import { searchTranscriptActivityIds } from "@/lib/call-notes-search";

/** Timeline search box's transcript half (brief item 7: "the transcript half needs a real query"). The visible-entries half is plain client-side filtering, done by the caller. */
export async function searchTranscriptsAction(query: string): Promise<string[]> {
  const user = await requireUser();
  return searchTranscriptActivityIds(user.workspaceId, query);
}
