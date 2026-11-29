"use client";

import { useState } from "react";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { CandidateBoard, type BoardCandidate } from "./candidate-board";
import { CandidatesTable, type CandidateRow } from "./candidates-table";

/** Round 5 screen 09: Board is the default view, List stays for sorting and bulk actions. */
export function CandidatesTab({
  mandateId,
  mandateTitle,
  organizationName,
  boardCandidates,
  rows,
  hiddenRows,
}: {
  mandateId: string;
  mandateTitle: string;
  organizationName: string;
  boardCandidates: BoardCandidate[];
  rows: CandidateRow[];
  hiddenRows: CandidateRow[];
}) {
  const [display, setDisplay] = useState<"board" | "list">("board");

  // R7 03: the board must not be squashed inside a white card any more — it
  // now uses the tab's full width directly, and the "N candidates · 1 ..."
  // summary that used to sit next to the toggle is gone too (the brief says
  // to remove it outright). The toggle itself stays on the left.
  return (
    <div className="min-w-0 flex-[3_1_600px]">
      <SegmentedToggle
        name="Board or list"
        value={display}
        onChange={setDisplay}
        options={[
          { value: "board", label: "Board" },
          { value: "list", label: "List" },
        ]}
      />
      <div className="mt-4">
        {display === "board" ? (
          <CandidateBoard candidates={boardCandidates} />
        ) : (
          <CandidatesTable mandateId={mandateId} rows={rows} hiddenRows={hiddenRows} mandateTitle={mandateTitle} organizationName={organizationName} />
        )}
      </div>
    </div>
  );
}
