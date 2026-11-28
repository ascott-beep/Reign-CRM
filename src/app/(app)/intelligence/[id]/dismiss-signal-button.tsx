"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { DismissDialog, type QueueItem } from "../review-queue";

/** Round 6 Part H (I4, R6 screen 06) -- the detail page's own "Dismiss" button, reusing the review queue's DismissDialog rather than a second reason picker. */
export function DismissSignalButton({ item }: { item: QueueItem }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Dismiss
      </Button>
      <DismissDialog item={item} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
