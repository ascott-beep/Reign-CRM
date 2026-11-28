"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SegmentedToggle } from "@/components/ui/segmented-toggle";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { label } from "@/lib/labels";
import { updateIntelligenceAction } from "../actions";
import { INTELLIGENCE_TYPES, INTELLIGENCE_CONFIDENCE_OPTIONS, INTELLIGENCE_RELEVANCE_OPTIONS } from "../signal-form-options";
import type { IntelligenceConfidence, IntelligenceType, CommercialRelevance } from "@prisma/client";

type EditableItem = {
  id: string;
  title: string;
  type: IntelligenceType;
  details: string | null;
  sourceUrl: string | null;
  confidence: IntelligenceConfidence;
  commercialRelevance: CommercialRelevance;
};

/** Round 6 Part H (I4, R6 screen 06) -- the Signal facts card's Edit link and the ⋯ menu's Edit item both open this. The organisation and owner aren't shown here (they're fixed once a signal is logged against a record); updateIntelligenceAction keeps them as they were. */
export function EditSignalDialog({ item, open, onClose }: { item: EditableItem; open: boolean; onClose: () => void }) {
  const [state, formAction] = useActionState(updateIntelligenceAction.bind(null, item.id), {});
  const errors = state.errors ?? {};
  const [type, setType] = useState<string>(item.type);
  const [confidence, setConfidence] = useState<IntelligenceConfidence>(item.confidence);
  const [relevance, setRelevance] = useState<CommercialRelevance>(item.commercialRelevance);

  useEffect(() => {
    if (state.success) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.success]);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit signal</DialogTitle>
        </DialogHeader>
        <form action={formAction} className="flex flex-col gap-4">
          <input type="hidden" name="confidence" value={confidence} />
          <input type="hidden" name="commercialRelevance" value={relevance} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="title">Title</Label>
            <Input id="title" name="title" defaultValue={item.title} />
            {errors.title ? <p className="text-xs text-[var(--color-status-danger-ink)]">{errors.title[0]}</p> : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="type">What happened</Label>
            <Select name="type" value={type} onValueChange={setType}>
              <SelectTrigger id="type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTELLIGENCE_TYPES.map((t) => (
                  <SelectItem key={t} value={t}>
                    {label(t)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="details">Summary</Label>
            <Textarea id="details" name="details" rows={3} defaultValue={item.details ?? ""} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sourceUrl">Source link</Label>
            <Input id="sourceUrl" name="sourceUrl" defaultValue={item.sourceUrl ?? ""} />
            {errors.sourceUrl ? <p className="text-xs text-[var(--color-status-danger-ink)]">{errors.sourceUrl[0]}</p> : null}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label>How sure are we?</Label>
              <SegmentedToggle options={INTELLIGENCE_CONFIDENCE_OPTIONS} value={confidence} onChange={setConfidence} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label>Relevance</Label>
              <SegmentedToggle options={INTELLIGENCE_RELEVANCE_OPTIONS} value={relevance as (typeof INTELLIGENCE_RELEVANCE_OPTIONS)[number]["value"]} onChange={setRelevance} />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <SubmitButton />
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Saving…" : "Save"}
    </Button>
  );
}
