"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MoneyInput } from "@/components/ui/money-input";
import { label } from "@/lib/labels";
import { CURRENCIES } from "@/lib/iso";
import { formatMoney } from "@/lib/utils";
import { formatShortDate } from "@/lib/datetime";
import { placeCandidateAction } from "./candidate-process-actions";

const EMPLOYMENT_TYPES = ["PERMANENT", "INTERIM", "FRACTIONAL", "FIXED_TERM", "CONTRACT"];
const GUARANTEE_MONTH_OPTIONS = [0, 3, 6, 9, 12];

type OfferOption = { id: string; status: string; baseAmount: string | null; baseCurrency: string | null; offerDate: string | null };
type MandateFeeTerms = {
  employmentType: string;
  baseCurrency: string | null;
  feeType: string;
  feePercentage: string | null;
  fixedFeeAmount: string | null;
  fixedFeeCurrency: string | null;
  guaranteeValue: number | null;
  guaranteeUnit: string | null;
};

function offerLabel(o: OfferOption): string {
  if (!o.baseAmount) return label(o.status);
  const base = `${formatMoney(o.baseAmount, o.baseCurrency)} base`;
  return o.offerDate ? `${base}, offered ${formatShortDate(o.offerDate)}` : base;
}

function computeFeeAmount(terms: MandateFeeTerms | null, baseAmountRaw: string): string {
  if (!terms) return "";
  if (terms.feeType === "FIXED_FEE") return terms.fixedFeeAmount ?? "";
  const pct = terms.feePercentage ? Number(terms.feePercentage) : null;
  const base = Number(baseAmountRaw);
  if (pct && base) return String(Math.round((pct / 100) * base));
  return "";
}

function feeCurrencyFor(terms: MandateFeeTerms | null): string {
  if (!terms) return "GBP";
  if (terms.feeType === "FIXED_FEE" && terms.fixedFeeCurrency) return terms.fixedFeeCurrency;
  return terms.baseCurrency ?? "GBP";
}

function guaranteeLabel(months: number): string {
  return months === 0 ? "No guarantee" : `${months} months`;
}

/**
 * C14: dropping a candidate on the Placed column (candidate-board.tsx), or
 * choosing "Record placement" from the candidate's detail dialog, both open
 * this same pop-up. Fee and employment type pre-fill from the mandate's own
 * terms; the agreed base pre-fills from whichever offer is picked.
 */
export function PlaceCandidateDialog({
  open,
  candidateProcessId,
  onClose,
  onDone,
  onCancelDrag,
}: {
  open: boolean;
  candidateProcessId: string | null;
  onClose: () => void;
  onDone: () => void;
  onCancelDrag?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [candidateName, setCandidateName] = useState("");
  const [offers, setOffers] = useState<OfferOption[]>([]);
  const [feeTerms, setFeeTerms] = useState<MandateFeeTerms | null>(null);

  const [acceptedOfferId, setAcceptedOfferId] = useState("");
  const [employmentType, setEmploymentType] = useState("PERMANENT");
  const [agreedBaseCurrency, setAgreedBaseCurrency] = useState("GBP");
  const [agreedBaseAmount, setAgreedBaseAmount] = useState("");
  const [feeCurrency, setFeeCurrency] = useState("GBP");
  const [feeAmount, setFeeAmount] = useState("");
  const [guaranteeMonths, setGuaranteeMonths] = useState("0");

  useEffect(() => {
    if (!candidateProcessId) return;
    fetch(`/api/candidate-processes/${candidateProcessId}`)
      .then((r) => r.json())
      .then((data) => {
        const loadedOffers: OfferOption[] = data.offers ?? [];
        const terms: MandateFeeTerms | null = data.mandate ?? null;
        setCandidateName(data.candidateName ?? "");
        setOffers(loadedOffers);
        setFeeTerms(terms);

        const defaultOffer = loadedOffers[0] ?? null;
        const baseAmount = defaultOffer?.baseAmount ?? "";
        setAcceptedOfferId(defaultOffer?.id ?? "");
        setEmploymentType(terms?.employmentType ?? "PERMANENT");
        setAgreedBaseCurrency(defaultOffer?.baseCurrency ?? terms?.baseCurrency ?? "GBP");
        setAgreedBaseAmount(baseAmount);
        setFeeCurrency(feeCurrencyFor(terms));
        setFeeAmount(computeFeeAmount(terms, baseAmount));
        const months = terms?.guaranteeUnit?.toLowerCase().startsWith("month") ? (terms.guaranteeValue ?? 0) : 0;
        setGuaranteeMonths(String(months));
      })
      .catch(() => {
        setOffers([]);
        setFeeTerms(null);
      });
  }, [candidateProcessId]);

  if (!candidateProcessId) return null;

  function selectOffer(offerId: string) {
    setAcceptedOfferId(offerId);
    const offer = offers.find((o) => o.id === offerId);
    const baseAmount = offer?.baseAmount ?? "";
    const baseCurrency = offer?.baseCurrency ?? agreedBaseCurrency;
    setAgreedBaseAmount(baseAmount);
    setAgreedBaseCurrency(baseCurrency);
    setFeeAmount(computeFeeAmount(feeTerms, baseAmount));
  }

  function handleAgreedBaseChange(raw: string) {
    setAgreedBaseAmount(raw);
    setFeeAmount(computeFeeAmount(feeTerms, raw));
  }

  async function handleSubmit(formData: FormData) {
    setError(null);
    setPending(true);
    try {
      await placeCandidateAction(formData);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to record placement.");
    } finally {
      setPending(false);
    }
  }

  function handleCancel() {
    onClose();
    onCancelDrag?.();
  }

  const guaranteeOptions = GUARANTEE_MONTH_OPTIONS.includes(Number(guaranteeMonths))
    ? GUARANTEE_MONTH_OPTIONS
    : [...GUARANTEE_MONTH_OPTIONS, Number(guaranteeMonths)].sort((a, b) => a - b);

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleCancel()}>
      <DialogContent className="max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Place {candidateName || "candidate"}</DialogTitle>
        </DialogHeader>
        <form action={handleSubmit} className="flex flex-col gap-4 py-1">
          <input type="hidden" name="candidateProcessId" value={candidateProcessId} />
          <input type="hidden" name="agreedBaseCurrency" value={agreedBaseCurrency} />
          <input type="hidden" name="feeCurrency" value={feeCurrency} />

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="acceptedOfferId">Accepted offer</Label>
            {offers.length === 0 ? (
              <div className="flex h-10 items-center rounded-md border border-[var(--color-line)] bg-[var(--color-sunk)] px-3 text-sm text-[var(--color-muted)]">
                No offer on file
              </div>
            ) : (
              <Select name="acceptedOfferId" value={acceptedOfferId} onValueChange={selectOffer}>
                <SelectTrigger id="acceptedOfferId">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {offers.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {offerLabel(o)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="placementDate">Placement date</Label>
              <DateMenu id="placementDate" name="placementDate" required defaultValue={new Date().toISOString().slice(0, 10)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="startDate">Start date</Label>
              <DateMenu id="startDate" name="startDate" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="employmentType">Employment type</Label>
              <Select name="employmentType" value={employmentType} onValueChange={setEmploymentType}>
                <SelectTrigger id="employmentType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EMPLOYMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {label(t)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agreedBaseAmount">Agreed base</Label>
              <div className="flex gap-2">
                <Select value={agreedBaseCurrency} onValueChange={setAgreedBaseCurrency}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Agreed base currency">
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
                <MoneyInput
                  key={`base-${acceptedOfferId}`}
                  id="agreedBaseAmount"
                  name="agreedBaseAmount"
                  currency={agreedBaseCurrency}
                  defaultValue={agreedBaseAmount}
                  onValueChange={handleAgreedBaseChange}
                  className="flex-1"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="feeAmount">Fee</Label>
              <div className="flex gap-2">
                <Select value={feeCurrency} onValueChange={setFeeCurrency}>
                  <SelectTrigger className="w-24 shrink-0" aria-label="Fee currency">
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
                <MoneyInput key={`fee-${feeAmount}`} id="feeAmount" name="feeAmount" currency={feeCurrency} defaultValue={feeAmount} className="flex-1" />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="guaranteeMonths">Guarantee</Label>
              <Select name="guaranteeMonths" value={guaranteeMonths} onValueChange={setGuaranteeMonths}>
                <SelectTrigger id="guaranteeMonths">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {guaranteeOptions.map((m) => (
                    <SelectItem key={m} value={String(m)}>
                      {guaranteeLabel(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {error ? <p className="text-sm text-[var(--color-status-danger-ink)]">{error}</p> : null}

          <DialogFooter>
            <Button type="button" variant="secondary" onClick={handleCancel}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Record placement"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
