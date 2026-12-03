"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@/components/ui/table";
import { EmptyState } from "@/components/shell/states";
import { formatMoney } from "@/lib/utils";
import { formatShortDate } from "@/lib/datetime";
import { markFeeInstalmentInvoicedAction, recordFeeInstalmentPaymentAction } from "./fees-actions";

export type FeeInstalmentRow = {
  id: string;
  label: string;
  trigger: string;
  amount: string;
  currency: string;
  invoicedAt: Date | null;
  dueDate: Date | null;
  paidAt: Date | null;
};

function statusBadge(row: FeeInstalmentRow) {
  if (row.paidAt) return <Badge tone="success">Paid {formatShortDate(row.paidAt)}</Badge>;
  if (row.invoicedAt && row.dueDate && row.dueDate.getTime() < Date.now()) return <Badge tone="danger">Overdue</Badge>;
  if (row.invoicedAt) return <Badge tone="info">Invoiced</Badge>;
  return <Badge tone="neutral">Ready to invoice</Badge>;
}

function SummaryBox({ title, amount, currency, detail, detailTone }: { title: string; amount: number; currency: string; detail: string; detailTone?: "warn" }) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-1 p-4">
        <span className="text-[13px] text-[var(--color-muted)]">{title}</span>
        <span className="text-[22px] font-light leading-tight">{formatMoney(amount, currency) || "£0"}</span>
        <span className={`text-xs ${detailTone === "warn" ? "text-[var(--color-warn)]" : "text-[var(--color-muted)]"}`}>{detail}</span>
      </CardContent>
    </Card>
  );
}

export function FeesTab({
  mandateId,
  instalments,
  totalFee,
  currency,
  feePercentage,
  baseAmountLabel,
}: {
  mandateId: string;
  instalments: FeeInstalmentRow[];
  totalFee: number;
  currency: string;
  feePercentage: number | null;
  baseAmountLabel: string | null;
}) {
  const [pending, startTransition] = useTransition();

  if (instalments.length === 0) {
    const estimateText = feePercentage && totalFee && baseAmountLabel ? `${feePercentage}% of ${baseAmountLabel} = ${formatMoney(totalFee, currency)}` : "";
    return (
      <Card>
        <CardContent className="pt-4">
          <EmptyState title="No fee set yet" description={estimateText} />
          <div className="mt-3 flex justify-center">
            <Button asChild size="sm">
              <Link href={`/mandates/${mandateId}/edit`}>Set fee</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const invoiced = instalments.filter((r) => r.invoicedAt).reduce((sum, r) => sum + Number(r.amount), 0);
  const paid = instalments.filter((r) => r.paidAt).reduce((sum, r) => sum + Number(r.amount), 0);
  const outstanding = instalments.filter((r) => r.invoicedAt && !r.paidAt).reduce((sum, r) => sum + Number(r.amount), 0);
  const invoicedCount = instalments.filter((r) => r.invoicedAt).length;
  const nextOutstanding = instalments.find((r) => r.invoicedAt && !r.paidAt);
  const lastPaid = [...instalments].filter((r) => r.paidAt).sort((a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0))[0];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <SummaryBox
          title="Total fee"
          amount={totalFee}
          currency={currency}
          detail={feePercentage && baseAmountLabel ? `${feePercentage}% of ${baseAmountLabel}` : ""}
        />
        <SummaryBox title="Invoiced" amount={invoiced} currency={currency} detail={`${invoicedCount} of ${instalments.length} instalment${instalments.length === 1 ? "" : "s"}`} />
        <SummaryBox title="Paid" amount={paid} currency={currency} detail={lastPaid ? lastPaid.label : ""} />
        <SummaryBox
          title="Outstanding"
          amount={outstanding}
          currency={currency}
          detail={nextOutstanding ? `${nextOutstanding.label} invoice${nextOutstanding.dueDate ? ` · due ${formatShortDate(nextOutstanding.dueDate)}` : ""}` : ""}
          detailTone={outstanding > 0 ? "warn" : undefined}
        />
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="px-5 pb-1 pt-4">
            <h3 className="text-base font-semibold">Instalments</h3>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Instalment</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Invoiced</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {instalments.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>
                    <span className="block font-medium text-[var(--color-ink)]">{row.label}</span>
                    <span className="block text-xs text-[var(--color-muted)]">{row.trigger}</span>
                  </TableCell>
                  <TableCell>{formatMoney(row.amount, row.currency)}</TableCell>
                  <TableCell>{row.invoicedAt ? formatShortDate(row.invoicedAt) : "Not yet"}</TableCell>
                  <TableCell>{row.dueDate ? formatShortDate(row.dueDate) : "Not yet"}</TableCell>
                  <TableCell>{statusBadge(row)}</TableCell>
                  <TableCell>
                    {!row.invoicedAt ? (
                      <Button
                        type="button"
                        size="sm"
                        disabled={pending}
                        onClick={() => startTransition(async () => { await markFeeInstalmentInvoicedAction(row.id); })}
                      >
                        Mark invoiced
                      </Button>
                    ) : !row.paidAt ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={pending}
                        onClick={() => startTransition(async () => { await recordFeeInstalmentPaymentAction(row.id); })}
                      >
                        Record payment
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
