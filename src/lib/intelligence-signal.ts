import { PRACTICES, roleGroupsForPractice, allRoleTitles, titleInitials, type Practice } from "@/lib/practices";

/**
 * Round 6 Part H (I3): a signal's role for "Create opportunity" and the
 * signal detail page's Practice field isn't a structured field anywhere in
 * the data model -- it either comes from the AI research agent's own
 * "Likely role:" line in `details` (see intelligence-claude-provider.ts), or,
 * for a hand-logged signal with no such line, has to be read out of the
 * title/details text itself. This does that with the same vocabulary
 * RolePicker already searches (every title across the four practices, plus
 * its initials for abbreviations like "CFO"), rather than a separate guess:
 * a signal that says "the current CFO has been interviewing externally"
 * resolves to "Chief Financial Officer", matching the worked example in the
 * brief ("Leadership change of a CFO -> Chief Financial Officer"). Returns
 * null when nothing in the text matches a known title or abbreviation --
 * callers must leave the role blank rather than invent one from the signal
 * type alone (a "Leadership change" or "Finance team weakness" signal
 * doesn't by itself name a specific title).
 */
export function deriveRoleFromSignal(title: string, details: string | null | undefined): { role: string; practice: Practice | undefined } | null {
  const likelyRole = details?.match(/^Likely role:\s*(.+)$/m)?.[1]?.trim();
  if (likelyRole) return { role: likelyRole, practice: practiceForRoleTitle(likelyRole) };

  const text = `${title} ${details ?? ""}`;
  const titles = allRoleTitles();

  // Longest full-title match first (e.g. "Chief Financial Officer" written out in full beats a shorter false-positive).
  const byLength = [...titles].sort((a, b) => b.length - a.length);
  for (const candidate of byLength) {
    if (new RegExp(`\\b${escapeRegExp(candidate)}\\b`, "i").test(text)) {
      return { role: candidate, practice: practiceForRoleTitle(candidate) };
    }
  }

  // Then a whole-word abbreviation match ("CFO", "FD", …) against each title's initials.
  for (const candidate of titles) {
    const abbrev = titleInitials(candidate);
    if (abbrev.length < 2 || abbrev.length > 4) continue;
    if (new RegExp(`\\b${abbrev}\\b`).test(text)) {
      return { role: candidate, practice: practiceForRoleTitle(candidate) };
    }
  }

  return null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A role title found in signal text, matched back to one of the four practices (not Other or a custom title). */
function practiceForRoleTitle(title: string): Practice | undefined {
  for (const practice of PRACTICES) {
    for (const group of roleGroupsForPractice(practice)) {
      if (group.titles.some((t) => t.toLowerCase() === title.toLowerCase())) return practice;
    }
  }
  return undefined;
}

/**
 * Round 6 Part H (I4, R6 screen 06): the design's title is "Company: what
 * happened" -- every signal's own `title` already starts with its
 * organisation's name (hand-logged signals via Log signal's own
 * "{org} · {type}" convention, researched ones via the agent's own
 * "{org} {headline}" convention), so this strips that leading name back off
 * and rejoins it with a colon, rather than showing the organisation name
 * twice over. Falls back to the title unchanged if it doesn't start with
 * the organisation's name (never invents a headline that isn't there).
 */
/**
 * Round 11 Pack B fix 1: the research agent's own `summary` is often a full
 * sentence or two, not a headline -- this is what turns one into the short
 * (12 words max) line Market signals and every other signal list actually
 * show as `title`. The agent's full summary still isn't lost: callers store
 * it in `details` alongside this.
 */
export function shortHeadline(summary: string, maxWords = 12): string {
  const words = summary.trim().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(0, maxWords).join(" ");
}

export function signalHeadline(title: string, organizationName: string): string {
  const prefixes = [`${organizationName} · `, `${organizationName}: `, `${organizationName} - `, `${organizationName} `];
  for (const prefix of prefixes) {
    if (title.toLowerCase().startsWith(prefix.toLowerCase())) {
      const rest = title.slice(prefix.length).trim();
      if (rest) return rest;
    }
  }
  return title;
}
