import Link from "next/link";
import { cn } from "@/lib/utils";

// Round 11 Pack C (C10): hairline 0.5px #f0f2f5 column dividers, the same convention as the People list (B3/B5).
const DIVIDER = "border-l-[0.5px] border-l-[#f0f2f5] -ml-5 pl-5";
const GRID = "grid grid-cols-[minmax(0,1.6fr)_140px_140px_140px_140px_160px] items-center gap-0";

export type LiveMandateListRow = {
  id: string;
  title: string;
  organizationName: string;
  stageLabel: string;
  candidateCount: number;
  feeText: string | null;
  targetDateText: string | null;
  ownerName: string;
};

export type ClosedMandateListRow = {
  id: string;
  title: string;
  organizationName: string;
  outcome: string;
  placedCandidateName: string | null;
  feeText: string | null;
  closedDateText: string | null;
  ownerName: string;
};

function RoleAndClient({ title, organizationName }: { title: string; organizationName: string }) {
  return (
    <span className="min-w-0 pr-5">
      <span className="block text-[13.5px]">{title}</span>
      <span className="block text-xs text-[var(--color-muted)]">{organizationName}</span>
    </span>
  );
}

export function LiveMandatesList({ rows }: { rows: LiveMandateListRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-4 py-10 text-center text-sm text-[var(--color-muted)]">No live mandates.</div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
      <div className={cn(GRID, "min-w-[900px] px-5 text-xs text-[var(--color-muted)]")} style={{ height: 44 }}>
        <span>Role and client</span>
        <span className={DIVIDER}>Stage</span>
        <span className={DIVIDER}>Candidates</span>
        <span className={DIVIDER}>Fee</span>
        <span className={DIVIDER}>Target date</span>
        <span className={DIVIDER}>Owner</span>
      </div>
      {rows.map((r, i) => (
        <Link key={r.id} href={`/mandates/${r.id}`} className={cn(GRID, "min-w-[900px] min-h-[60px] px-5 text-[var(--color-ink)] no-underline", i > 0 && "border-t border-[var(--color-line)]")}>
          <RoleAndClient title={r.title} organizationName={r.organizationName} />
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.stageLabel}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.candidateCount}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.feeText ?? ""}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.targetDateText ?? ""}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.ownerName}</span>
        </Link>
      ))}
    </div>
  );
}

export function ClosedMandatesList({ rows }: { rows: ClosedMandateListRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)] px-4 py-10 text-center text-sm text-[var(--color-muted)]">No closed mandates.</div>
    );
  }
  return (
    <div className="overflow-x-auto rounded-[6px] border border-[var(--color-line)] bg-[var(--color-card)]">
      <div className={cn(GRID, "min-w-[900px] px-5 text-xs text-[var(--color-muted)]")} style={{ height: 44 }}>
        <span>Role and client</span>
        <span className={DIVIDER}>Outcome</span>
        <span className={DIVIDER}>Placed</span>
        <span className={DIVIDER}>Fee</span>
        <span className={DIVIDER}>Closed</span>
        <span className={DIVIDER}>Owner</span>
      </div>
      {rows.map((r, i) => (
        <Link key={r.id} href={`/mandates/${r.id}`} className={cn(GRID, "min-w-[900px] min-h-[60px] px-5 text-[var(--color-ink)] no-underline", i > 0 && "border-t border-[var(--color-line)]")}>
          <RoleAndClient title={r.title} organizationName={r.organizationName} />
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.outcome}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.placedCandidateName ?? ""}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.feeText ?? ""}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.closedDateText ?? ""}</span>
          <span className={cn(DIVIDER, "truncate text-[13.5px] text-[var(--color-ink2)]")}>{r.ownerName}</span>
        </Link>
      ))}
    </div>
  );
}
