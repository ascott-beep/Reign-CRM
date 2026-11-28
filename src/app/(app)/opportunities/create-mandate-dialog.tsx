"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatMoney } from "@/lib/utils";
import { formatMoneyAsTyped } from "@/components/ui/money-input";
import { CURRENCIES } from "@/lib/iso";
import { convertOpportunityToMandateAction } from "./actions";

type WonDetails = {
  opportunityName: string;
  orgName: string;
  role: string;
  ownerId: string;
  estimatedFeeAmount: string | null;
  estimatedFeeCurrency: string;
  users: { id: string; name: string }[];
  clientContactName: string | null;
  clientContactCount: number;
  activityCount: number;
  noteCount: number;
  documentCount: number;
};

/**
 * d01 "Create the mandate for this search" — opens from the opportunity record's
 * stage bar or a pipeline card's ⋯ menu. ROUND-2.md section 2: "a short dialog: fee,
 * start date, lead consultant. Everything else carries over automatically... role,
 * contacts, notes, files and activity history." Those three fields are all this
 * dialog asks for; everything else is editable on the mandate itself.
 *
 * Round 6 Q6 (R6 Part B): the fee/start date/lead consultant fields used to be
 * gated on the `/won-details` fetch resolving (the owner <Select> was disabled and
 * had no options, and the Convert button itself was disabled, until `current`
 * loaded) -- a dialog that visibly couldn't be used for the ~1 second the fetch
 * took. None of those three fields actually need the fetch to be usable: fee and
 * start date are plain inputs with sensible blank defaults, and leaving the lead
 * consultant unset is safe too, since convertOpportunityToMandateAction already
 * falls back to the opportunity's current owner when no override is sent. So
 * nothing here is disabled or blocked on `current` any more -- only the "these
 * move to the mandate" summary line (Q6) and the dialog's own description (when
 * the caller doesn't already know it) wait on the background fetch, filling in
 * once it resolves rather than holding up the rest of the form.
 */
export function CreateMandateDialog({
  open,
  opportunityId,
  context,
  onClose,
}: {
  open: boolean;
  opportunityId: string | null;
  /** e.g. "Chief Financial Officer · Corvid Software" — already known synchronously by every caller, so the dialog never has to wait on the fetch to show its own subtitle. */
  context?: string;
  onClose: () => void;
}) {
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [data, setData] = useState<WonDetails | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [agreedFee, setAgreedFee] = useState("");
  const [agreedFeeCurrency, setAgreedFeeCurrency] = useState("GBP");
  const [startDate, setStartDate] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !opportunityId) return;
    fetch(`/api/opportunities/${opportunityId}/won-details`)
      .then((r) => r.json())
      .then((d: WonDetails) => {
        setData(d);
        setLoadedFor(opportunityId);
        // Only fill in a field the user hasn't already touched (or started
        // typing into before this resolved) -- never clobber something they
        // typed in the near-instant window before the background fetch lands.
        setOwnerId((prev) => prev || d.ownerId);
        setAgreedFee((prev) => prev || d.estimatedFeeAmount || "");
        // Round 6 Part A item 8 (Q9) -- an opportunity with no estimated fee yet has
        // estimatedFeeCurrency null at runtime (its type here says string, but the
        // database column is nullable). Submitting "null" as a 4-character string
        // failed the server action's currency validation, which made the WHOLE
        // overrides object parse fail and silently drop every field, including the
        // start date typed just above it -- not just the currency.
        setAgreedFeeCurrency((prev) => (prev === "GBP" ? d.estimatedFeeCurrency || "GBP" : prev));
      })
      .catch(() => setError("Could not load this opportunity."));
  }, [open, opportunityId]);

  if (!open || !opportunityId) return null;
  const current = loadedFor === opportunityId ? data : null;

  async function handleSubmit() {
    if (!opportunityId) return;
    setPending(true);
    setError(null);
    try {
      const fd = new FormData();
      // Round 6 Q6 -- same landmine Q9 already found with currency: the server
      // action's override schema requires a non-empty string wherever a field is
      // sent at all, so an empty ownerId (submitted before the background fetch
      // had set a default) failed validation and silently dropped every other
      // override with it, including the fee and start date just typed above.
      // Omit it entirely when unset; the action already falls back to the
      // opportunity's current owner in that case.
      if (ownerId) fd.set("ownerId", ownerId);
      if (agreedFee) fd.set("agreedFeeAmount", agreedFee);
      fd.set("agreedFeeCurrency", agreedFeeCurrency);
      if (startDate) fd.set("startDate", startDate);
      await convertOpportunityToMandateAction(opportunityId, fd);
    } catch {
      // convertOpportunityToMandateAction redirects on success (throws NEXT_REDIRECT) — only real errors land here.
      setError("Failed to create the mandate.");
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Convert to mandate</DialogTitle>
          {context ? (
            <DialogDescription>{context}</DialogDescription>
          ) : current ? (
            <DialogDescription>
              {current.role} · {current.orgName}
            </DialogDescription>
          ) : null}
        </DialogHeader>

        <div className="flex flex-col gap-[18px] py-1">
          <div className="grid grid-cols-[auto_1fr] gap-3">
            <div>
              <Label htmlFor="agreedFeeCurrency">Agreed fee</Label>
              <Select value={agreedFeeCurrency} onValueChange={setAgreedFeeCurrency}>
                <SelectTrigger id="agreedFeeCurrency" className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CURRENCIES.map((c) => (
                    <SelectItem key={c.code} value={c.code}>
                      {c.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="agreedFee">&nbsp;</Label>
              <Input
                id="agreedFee"
                type="text"
                inputMode="decimal"
                value={formatMoneyAsTyped(agreedFee, agreedFeeCurrency)}
                onChange={(e) => {
                  const digits = e.target.value.replace(/[^\d]/g, "");
                  setAgreedFee(digits ? String(Number(digits)) : "");
                }}
              />
            </div>
          </div>
          {current?.estimatedFeeAmount ? (
            <p className="-mt-3 text-xs text-[var(--color-muted)]">Estimate {formatMoney(current.estimatedFeeAmount, current.estimatedFeeCurrency)}</p>
          ) : null}

          <div>
            <Label htmlFor="startDate">Start date</Label>
            <DateMenu id="startDate" value={startDate} onChange={setStartDate} />
          </div>

          <div>
            <Label htmlFor="owner">Lead consultant</Label>
            <Select value={ownerId} onValueChange={setOwnerId}>
              <SelectTrigger id="owner">
                <SelectValue placeholder="Same as now" />
              </SelectTrigger>
              <SelectContent>
                {(current?.users ?? []).map((u) => (
                  <SelectItem key={u.id} value={u.id}>
                    {u.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Round 6 Q6/Q7: this used to be a highlighted info box with an explanatory
              sentence ("The opportunity only converts when you confirm.") gating the whole
              dialog on the same fetch as everything else. It's now a plain line that fills
              in once the background fetch resolves, and the dialog works perfectly well
              without it in the meantime -- so it's left out entirely until then, never a
              placeholder "Loading…" state. */}
          {current ? (
            <p className="text-xs text-[var(--color-ink-subtle)]">
              Moves to the new mandate:{" "}
              {current.clientContactName ? `${current.clientContactName} as client contact, ` : current.clientContactCount > 0 ? `${current.clientContactCount} client contacts, ` : ""}
              {current.activityCount} activit{current.activityCount === 1 ? "y" : "ies"}, {current.noteCount} note{current.noteCount === 1 ? "" : "s"} and {current.documentCount} file
              {current.documentCount === 1 ? "" : "s"}.
            </p>
          ) : null}

          {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
        </div>

        <DialogFooter className="items-center">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={pending}>
            {pending ? "Converting…" : "Convert to mandate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
