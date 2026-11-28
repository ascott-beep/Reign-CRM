import Link from "next/link";
import { Sparkles } from "lucide-react";

/**
 * Round 6 Part H (I1, R6 screen 07): a slim banner above the tabs, not the
 * full-page takeover this used to be (a big centred card that visually
 * replaced the To review/Accepted/Dismissed tabs and the real, manually
 * logged signals underneath it, which need no AI at all). "Set up" only
 * shows for admins, matching the screenshot exactly -- a Standard/Read-only
 * user sees the plain banner with nothing to click, since they can't change
 * the workspace's AI connection anyway.
 */
export function AiNotConnectedCard({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[var(--color-ai-line)] bg-[var(--color-ai-bg)] px-4 py-2.5 text-[13px] text-[var(--color-ink)]">
      <span className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-[var(--color-ai-icon)]" />
        AI not connected
      </span>
      {isAdmin ? (
        <Link href="/settings/connections" className="shrink-0 underline hover:text-[var(--color-accent)]">
          Set up
        </Link>
      ) : null}
    </div>
  );
}
