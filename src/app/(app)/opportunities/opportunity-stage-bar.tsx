"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InteractiveStageBar } from "@/components/ui/interactive-stage-bar";
import { changeOpportunityStageAction } from "./actions";
import { CreateMandateDialog } from "./create-mandate-dialog";

/**
 * Round 6 Q5 (R6 screen 04): "Convert to mandate sits at the end of the stage
 * bar. Normal button until the last stage, then it becomes the main (dark)
 * button." Previously a header button entirely separate from the bar; this
 * wraps the existing InteractiveStageBar and puts the button (plus its own
 * CreateMandateDialog, moved here from opportunity-header-actions.tsx) right
 * after it, divided by a thin vertical rule, matching the screenshot.
 */
export function OpportunityStageBar({
  opportunityId,
  currentStage,
  steps,
  currentIndex,
  days,
  recordName,
  context,
}: {
  opportunityId: string;
  currentStage: string;
  steps: { key: string; label: string }[];
  currentIndex: number;
  days: Partial<Record<string, number>>;
  recordName: string;
  /** e.g. "Chief Financial Officer · Corvid Software" — shown in the Convert dialog instantly, no fetch required. */
  context: string;
}) {
  const [pendingWon, setPendingWon] = useState(false);
  // Round 5 screen 08's rule, unchanged: the main stage once the opportunity has
  // reached the last open stage (or sits at Won without a mandate yet — an edge
  // case that can still happen for an opportunity marked Won before this round
  // removed the board's own Won drop column).
  const isConvertPrimary = currentStage === "PROPOSAL_OR_TERMS" || currentStage === "WON";

  return (
    <div className="flex items-center gap-4">
      <div className="flex-1">
        <InteractiveStageBar
          steps={steps}
          currentIndex={currentIndex}
          days={days}
          recordName={recordName}
          showDayCount={false}
          onChangeStage={async (toStage, note) => {
            await changeOpportunityStageAction({ opportunityId, toStage, notes: note });
          }}
        />
      </div>
      <div className="h-10 w-px shrink-0 bg-[var(--color-line)]" />
      <Button variant={isConvertPrimary ? "default" : "secondary"} className="shrink-0" onClick={() => setPendingWon(true)}>
        Convert to mandate <ArrowRight className="h-3.5 w-3.5" />
      </Button>
      <CreateMandateDialog open={pendingWon} opportunityId={pendingWon ? opportunityId : null} context={context} onClose={() => setPendingWon(false)} />
    </div>
  );
}
