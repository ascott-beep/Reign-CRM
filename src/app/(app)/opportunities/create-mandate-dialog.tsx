"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { DateMenu } from "@/components/ui/date-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { formatMoneyAsTyped } from "@/components/ui/money-input";
import { CURRENCIES } from "@/lib/iso";
import { label } from "@/lib/labels";
import { convertOpportunityToMandateAction, convertOpportunityToMandatesAction } from "./actions";

type OpenRole = { id: string; title: string; employmentType: string | null };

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
  kind: "COMPANY" | "ROLE";
  roles: OpenRole[];
};

type RoleRowState = { ticked: boolean; agreedFeeAmount: string; agreedFeeCurrency: string; ownerId: string };

/**
 * d01 "Create the mandate for this search" — opens from the opportunity record's
 * stage bar or a pipeline card's ⋯ menu. ROUND-2.md section 2: "a short dialog: fee,
 * start date, lead consultant. Everything else carries over automatically... role,
 * contacts, notes, files and activity history." Those three fields are all this
 * dialog asks for; everything else is editable on the mandate itself.
 *
 * Round 11 Pack C (C13): a company opportunity converts to several mandates at once,
 * one block per ticked role (R11ConvertMandates.png) -- a role opportunity keeps the
 * single-mandate pop-up from before, just restyled to match.
 */
export function CreateMandateDialog({
  open,
  opportunityId,
  context,
  kind,
  roles,
  onClose,
}: {
  open: boolean;
  opportunityId: string | null;
  /** e.g. "Chief Financial Officer · Corvid Software" — already known synchronously by every caller, so the dialog never has to wait on the fetch to show its own subtitle. */
  context?: string;
  kind: "COMPANY" | "ROLE";
  /** The opportunity's not-yet-converted roles -- empty for a role opportunity. */
  roles: OpenRole[];
  onClose: () => void;
}) {
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [data, setData] = useState<WonDetails | null>(null);
  const [ownerId, setOwnerId] = useState("");
  const [agreedFee, setAgreedFee] = useState("");
  const [agreedFeeCurrency, setAgreedFeeCurrency] = useState("GBP");
  const [startDate, setStartDate] = useState("");
  const [roleRows, setRoleRows] = useState<Record<string, RoleRowState>>(() =>
    Object.fromEntries(roles.map((r) => [r.id, { ticked: true, agreedFeeAmount: "", agreedFeeCurrency: "GBP", ownerId: "" }])),
  );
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
        setRoleRows((prev) => {
          const next: Record<string, RoleRowState> = {};
          for (const r of d.roles) {
            const existing = prev[r.id];
            next[r.id] = {
              ticked: existing?.ticked ?? true,
              ownerId: existing?.ownerId ?? "",
              agreedFeeAmount: existing?.agreedFeeAmount || d.estimatedFeeAmount || "",
              agreedFeeCurrency: existing && existing.agreedFeeCurrency !== "GBP" ? existing.agreedFeeCurrency : d.estimatedFeeCurrency || "GBP",
            };
          }
          return next;
        });
      })
      .catch(() => setError("Could not load this opportunity."));
  }, [open, opportunityId]);

  if (!open || !opportunityId) return null;
  const current = loadedFor === opportunityId ? data : null;
  const tickedIds = Object.entries(roleRows)
    .filter(([, r]) => r.ticked)
    .map(([id]) => id);

  function setRoleRow(id: string, patch: Partial<RoleRowState>) {
    setRoleRows((prev) => {
      const existing = prev[id] ?? { ticked: true, agreedFeeAmount: "", agreedFeeCurrency: "GBP", ownerId: "" };
      return { ...prev, [id]: { ...existing, ...patch } };
    });
  }

  async function handleSubmit() {
    if (!opportunityId) return;
    setPending(true);
    setError(null);
    try {
      if (kind === "COMPANY") {
        const fd = new FormData();
        fd.set(
          "roles",
          JSON.stringify(
            tickedIds.map((id) => {
              const row = roleRows[id];
              return { roleId: id, agreedFeeAmount: row?.agreedFeeAmount || undefined, agreedFeeCurrency: row?.agreedFeeCurrency, ownerId: row?.ownerId || undefined };
            }),
          ),
        );
        if (startDate) fd.set("startDate", startDate);
        await convertOpportunityToMandatesAction(opportunityId, fd);
      } else {
        // Round 6 Q6 -- same landmine Q9 already found with currency: the server
        // action's override schema requires a non-empty string wherever a field is
        // sent at all, so an empty ownerId (submitted before the background fetch
        // had set a default) failed validation and silently dropped every other
        // override with it, including the fee and start date just typed above.
        // Omit it entirely when unset; the action already falls back to the
        // opportunity's current owner in that case.
        const fd = new FormData();
        if (ownerId) fd.set("ownerId", ownerId);
        if (agreedFee) fd.set("agreedFeeAmount", agreedFee);
        fd.set("agreedFeeCurrency", agreedFeeCurrency);
        if (startDate) fd.set("startDate", startDate);
        await convertOpportunityToMandateAction(opportunityId, fd);
      }
    } catch {
      // Both actions redirect on success (throws NEXT_REDIRECT) — only real errors land here.
      setError("Failed to create the mandate.");
      setPending(false);
    }
  }

  const submitLabel =
    kind === "COMPANY" ? (pending ? "Creating…" : tickedIds.length === 1 ? "Create 1 mandate" : `Create ${tickedIds.length} mandates`) : pending ? "Converting…" : "Convert to mandate";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className={kind === "COMPANY" ? "max-w-[600px]" : "max-w-[480px]"}>
        <DialogHeader>
          <DialogTitle>{kind === "COMPANY" ? "Convert to mandates" : "Convert to mandate"}</DialogTitle>
          {context ? (
            <DialogDescription>{context}</DialogDescription>
          ) : current ? (
            <DialogDescription>
              {current.role} · {current.orgName}
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {kind === "COMPANY" ? (
          <div className="flex flex-col gap-[18px] py-1">
            <div className="flex flex-col divide-y divide-[var(--color-line)]">
              {roles.map((r) => {
                const row = roleRows[r.id];
                if (!row) return null;
                return (
                  <div key={r.id} className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0">
                    <label className="flex items-center gap-2.5">
                      <Checkbox checked={row.ticked} onCheckedChange={(v) => setRoleRow(r.id, { ticked: Boolean(v) })} />
                      <span className="text-[14px] font-medium">{r.title}</span>
                      {r.employmentType ? <span className="text-[13px] text-[var(--color-muted)]">{label(r.employmentType)}</span> : null}
                    </label>
                    <div className="ml-[26px] grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-[12px] text-[var(--color-muted)]">Agreed fee</Label>
                        <div className="mt-1 grid grid-cols-[auto_1fr] gap-2">
                          <Select value={row.agreedFeeCurrency} onValueChange={(v) => setRoleRow(r.id, { agreedFeeCurrency: v })}>
                            <SelectTrigger className="w-24">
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
                          <Input
                            type="text"
                            inputMode="decimal"
                            value={formatMoneyAsTyped(row.agreedFeeAmount, row.agreedFeeCurrency)}
                            onChange={(e) => {
                              const digits = e.target.value.replace(/[^\d]/g, "");
                              setRoleRow(r.id, { agreedFeeAmount: digits ? String(Number(digits)) : "" });
                            }}
                          />
                        </div>
                      </div>
                      <div>
                        <Label className="text-[12px] text-[var(--color-muted)]">Lead consultant</Label>
                        <Select value={row.ownerId} onValueChange={(v) => setRoleRow(r.id, { ownerId: v })}>
                          <SelectTrigger className="mt-1">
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
                    </div>
                  </div>
                );
              })}
            </div>

            <div>
              <Label htmlFor="mandatesStartDate">Start date</Label>
              <DateMenu id="mandatesStartDate" value={startDate} onChange={setStartDate} />
            </div>

            {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
          </div>
        ) : (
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

            {error ? <p className="text-sm text-[var(--color-warn)]">{error}</p> : null}
          </div>
        )}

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
          <Button type="button" onClick={handleSubmit} disabled={pending || (kind === "COMPANY" && tickedIds.length === 0)}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
