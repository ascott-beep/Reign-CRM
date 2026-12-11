"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InteractiveStageBar } from "@/components/ui/stage-bar";
import { changeOpportunityStageAction } from "./actions";
import { CreateMandateDialog } from "./create-mandate-dialog";

/**
 * Round 11 Pack C (C4): now built on the shared StageBar/InteractiveStageBar
 * (numbered circles, powder blue) instead of the old segment-and-line
 * StageProgressBar. Convert to mandate(s) is the bar's own `action` slot,
 * same row, inside the card (previously a header button entirely separate
 * from the bar, divided by its own rule).
 */
export function OpportunityStageBar({
  opportunityId,
  currentStage,
  steps,
  currentIndex,
  recordName,
  context,
  kind,
  roles,
}: {
  opportunityId: string;
  currentStage: string;
  steps: { key: string; label: string }[];
  currentIndex: number;
  recordName: string;
  /** e.g. "Chief Financial Officer · Corvid Software" — shown in the Convert dialog instantly, no fetch required. */
  context: string;
  /** Round 11 Pack C (C13): a company opportunity converts to several mandates, one per ticked role. */
  kind: "COMPANY" | "ROLE";
  roles: { id: string; title: string; employmentType: string | null }[];
}) {
  const [pendingWon, setPendingWon] = useState(false);
  // Round 5 screen 08's rule, unchanged: the main stage once the opportunity has
  // reached the last open stage (or sits at Won without a mandate yet — an edge
  // case that can still happen for an opportunity marked Won before this round
  // removed the board's own Won drop column).
  const isConvertPrimary = currentStage === "PROPOSAL_OR_TERMS" || currentStage === "WON";
  const buttonLabel = kind === "COMPANY" && roles.length >= 2 ? "Convert to mandates" : "Convert to mandate";

  return (
    <>
      <InteractiveStageBar
        steps={steps}
        currentIndex={currentIndex}
        recordName={recordName}
        onChangeStage={async (toStage, note) => {
          await changeOpportunityStageAction({ opportunityId, toStage, notes: note });
        }}
        action={
          <Button variant={isConvertPrimary ? "default" : "secondary"} onClick={() => setPendingWon(true)}>
            {buttonLabel} <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        }
      />
      <CreateMandateDialog open={pendingWon} opportunityId={pendingWon ? opportunityId : null} context={context} kind={kind} roles={roles} onClose={() => setPendingWon(false)} />
    </>
  );
}
