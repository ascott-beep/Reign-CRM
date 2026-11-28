"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CreateOpportunityFromSignalDialog } from "../create-opportunity-from-signal-dialog";

/**
 * Round 6 Part A item 6 (I3) -- the signal detail page used to one-click
 * submit straight to convertIntelligenceToOpportunityAction (no pre-fill, no
 * review), skipping the Round 5 screen 11 dialog entirely. This opens that
 * same dialog instead, the same as the review queue's own "Create
 * opportunity" action. Round 6 Part H (I4, R6 screen 06): sentence case
 * "Create opportunity" (was Title Case "Convert to Opportunity"), with the
 * same "+" the screenshot shows, not an arrow icon.
 */
export function ConvertToOpportunityButton({
  item,
}: {
  item: { id: string; title: string; organization: { name: string }; sources: { url: string; title: string | null }[] };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="h-4 w-4" /> Create opportunity
      </Button>
      <CreateOpportunityFromSignalDialog item={item} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
