import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { label } from "@/lib/labels";
import { formatMoney } from "@/lib/utils";
import { formatDate } from "@/lib/datetime";
import { CANDIDATE_BOARD_COLUMNS, candidateBoardColumn } from "@/lib/rules";
import type { CandidateProcessStage } from "@prisma/client";
import { ViewAllCandidatesLink } from "./mandate-tabs";
import { MandateCriteriaDialog, type EditableCriterion } from "./mandate-criteria-dialog";

const LABEL_COL = "130px";

function InfoCard({ title, editHref, children }: { title: string; editHref?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[15px] font-medium">{title}</h3>
          {editHref ? (
            <Link href={editHref} className="text-[13px] text-[var(--color-accent)]">
              Edit
            </Link>
          ) : null}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

function Fact({ label: factLabel, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid items-start gap-2 py-1.5 text-[13.5px]" style={{ gridTemplateColumns: `${LABEL_COL} 1fr` }}>
      <dt className="text-[var(--color-muted)]">{factLabel}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function Bullets({ text }: { text: string }) {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul className="list-disc space-y-1 pl-4 text-[13.5px] leading-[22px] text-[var(--color-ink2)]">
      {lines.map((l, i) => (
        <li key={i}>{l}</li>
      ))}
    </ul>
  );
}

export function MandateOverviewTab({
  mandateId,
  editHref,
  candidateStages,
  roleSummary,
  businessContext,
  requiredExperience,
  preferredExperience,
  criteria,
  minBaseAmount,
  maxBaseAmount,
  baseCurrency,
  bonusInformation,
  equityInformation,
  feeText,
  engagementModel,
  paymentTermsDays,
  termsSignedDate,
  targetShortlistDate,
  targetCompletionDate,
  hiringManagerName,
  hrContactName,
  reportsTo,
  fundNames,
  seniority,
  confidentiality,
  ownerName,
}: {
  mandateId: string;
  editHref: string;
  candidateStages: CandidateProcessStage[];
  roleSummary: string | null;
  businessContext: string | null;
  requiredExperience: string | null;
  preferredExperience: string | null;
  criteria: EditableCriterion[];
  minBaseAmount: number | null;
  maxBaseAmount: number | null;
  baseCurrency: string | null;
  bonusInformation: string | null;
  equityInformation: string | null;
  feeText: string;
  engagementModel: string;
  paymentTermsDays: number | null;
  termsSignedDate: Date | null;
  targetShortlistDate: Date | null;
  targetCompletionDate: Date | null;
  hiringManagerName: string | null;
  hrContactName: string | null;
  /** Round 11 Pack C (C8): who the role reports to, from the brief call. */
  reportsTo: string | null;
  fundNames: string[];
  seniority: string | null;
  confidentiality: string;
  ownerName: string;
}) {
  const counts = Object.fromEntries(CANDIDATE_BOARD_COLUMNS.map((c) => [c, 0])) as Record<(typeof CANDIDATE_BOARD_COLUMNS)[number], number>;
  for (const stage of candidateStages) {
    const column = candidateBoardColumn(stage);
    if (column) counts[column]++;
  }

  const baseSalaryText =
    minBaseAmount && maxBaseAmount
      ? `${formatMoney(minBaseAmount, baseCurrency)} to ${formatMoney(maxBaseAmount, baseCurrency)}`
      : maxBaseAmount
        ? formatMoney(maxBaseAmount, baseCurrency)
        : minBaseAmount
          ? formatMoney(minBaseAmount, baseCurrency)
          : "";

  const hasBrief = Boolean(roleSummary || businessContext || requiredExperience || preferredExperience);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex flex-col gap-4">
        <Card>
          <CardContent className="flex flex-col gap-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-medium">Candidates</h3>
              <ViewAllCandidatesLink />
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {CANDIDATE_BOARD_COLUMNS.map((c) => (
                <div key={c} className="flex h-[76px] flex-col items-center justify-center rounded-[8px] border border-[#e1e6ec] bg-[#f8fafc] text-center dark:bg-[var(--color-sunk)]">
                  <span className="text-[20px] leading-none">{counts[c]}</span>
                  <span className="mt-1.5 text-[12px] leading-none text-[var(--color-muted)]">{c}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <InfoCard title="The brief" editHref={editHref}>
          {!hasBrief ? (
            <p className="text-[13.5px] text-[var(--color-muted)]">No brief yet.</p>
          ) : (
            <div className="flex flex-col gap-4">
              {roleSummary ? (
                <div>
                  <h4 className="mb-1 text-xs text-[var(--color-muted)]">Role summary</h4>
                  <p className="whitespace-pre-wrap text-[13.5px] leading-[22px] text-[var(--color-ink2)]">{roleSummary}</p>
                </div>
              ) : null}
              {businessContext ? (
                <div>
                  <h4 className="mb-1 text-xs text-[var(--color-muted)]">Business context</h4>
                  <p className="whitespace-pre-wrap text-[13.5px] leading-[22px] text-[var(--color-ink2)]">{businessContext}</p>
                </div>
              ) : null}
              {requiredExperience || preferredExperience ? (
                <div className="grid grid-cols-2 gap-4">
                  {requiredExperience ? (
                    <div>
                      <h4 className="mb-1 text-xs text-[var(--color-muted)]">Must haves</h4>
                      <Bullets text={requiredExperience} />
                    </div>
                  ) : null}
                  {preferredExperience ? (
                    <div>
                      <h4 className="mb-1 text-xs text-[var(--color-muted)]">Nice to have</h4>
                      <Bullets text={preferredExperience} />
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}
        </InfoCard>

        <Card>
          <CardContent className="flex flex-col gap-1 p-4">
            <div className="mb-1 flex items-center justify-between">
              <h3 className="text-[15px] font-medium">Assessment criteria</h3>
              <MandateCriteriaDialog mandateId={mandateId} criteria={criteria} trigger={<button className="text-[13px] text-[var(--color-accent)]">Edit</button>} />
            </div>
            {criteria.length === 0 ? (
              <div className="flex items-center justify-between py-2">
                <p className="text-[13.5px] text-[var(--color-muted)]">No assessment criteria yet</p>
                <MandateCriteriaDialog mandateId={mandateId} criteria={criteria} trigger={<button className="flex items-center gap-1 text-[13px] text-[var(--color-accent)]">+ Add a criterion</button>} />
              </div>
            ) : (
              <div className="flex flex-col">
                {criteria.map((c, i) => (
                  <div key={c.id ?? i} className={i > 0 ? "border-t border-[var(--color-line)] py-3" : "py-3 first:pt-1"}>
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-[13.5px] font-medium">{c.title}</span>
                      <span className="shrink-0 text-[12.5px] text-[var(--color-muted)]">{label(c.priority)}</span>
                    </div>
                    {c.description ? <p className="mt-1 text-[13.5px] leading-[22px] text-[var(--color-ink2)]">{c.description}</p> : null}
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-4">
        <InfoCard title="Package and fee" editHref={editHref}>
          {baseSalaryText ? <Fact label="Base salary">{baseSalaryText}</Fact> : null}
          {bonusInformation ? <Fact label="Bonus">{bonusInformation}</Fact> : null}
          {equityInformation ? <Fact label="Equity">{equityInformation}</Fact> : null}
          {feeText ? <Fact label="Fee">{feeText}</Fact> : null}
          <Fact label="Model">{label(engagementModel)}</Fact>
          {paymentTermsDays ? <Fact label="Payment terms">{`${paymentTermsDays} days`}</Fact> : null}
        </InfoCard>

        <InfoCard title="Key dates" editHref={editHref}>
          {termsSignedDate ? <Fact label="Terms signed">{formatDate(termsSignedDate)}</Fact> : null}
          {targetShortlistDate ? <Fact label="Target shortlist">{formatDate(targetShortlistDate)}</Fact> : null}
          {targetCompletionDate ? <Fact label="Target completion">{formatDate(targetCompletionDate)}</Fact> : null}
        </InfoCard>

        <InfoCard title="Client side" editHref={editHref}>
          {hiringManagerName ? <Fact label="Hiring manager">{hiringManagerName}</Fact> : null}
          {hrContactName ? <Fact label="HR contact">{hrContactName}</Fact> : null}
          {reportsTo ? <Fact label="Reports to">{reportsTo}</Fact> : null}
          {fundNames.length > 0 ? <Fact label="Funds">{fundNames.join(", ")}</Fact> : null}
        </InfoCard>

        <InfoCard title="Details" editHref={editHref}>
          {seniority ? <Fact label="Seniority">{label(seniority)}</Fact> : null}
          <Fact label="Confidentiality">{label(confidentiality)}</Fact>
          <Fact label="Owner">{ownerName}</Fact>
        </InfoCard>
      </div>
    </div>
  );
}
