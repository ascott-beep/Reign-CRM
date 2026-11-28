"use client";

import { useState } from "react";
import { EditSignalDialog } from "./edit-signal-dialog";
import type { IntelligenceConfidence, IntelligenceType, CommercialRelevance } from "@prisma/client";

type Item = {
  id: string;
  title: string;
  type: IntelligenceType;
  details: string | null;
  sourceUrl: string | null;
  confidence: IntelligenceConfidence;
  commercialRelevance: CommercialRelevance;
};

/** Round 6 Part H (I4, R6 screen 06) -- the "Signal" facts card's own Edit link, opening the same dialog as the ⋯ menu's Edit item (each has its own independent open state, which is fine since only one can be in use at a time). */
export function EditSignalLink({ item }: { item: Item }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="text-[12.5px] text-[var(--color-accent)] hover:underline">
        Edit
      </button>
      <EditSignalDialog item={item} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
