import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(firstName: string, lastName: string) {
  return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
}

export function formatMoney(
  amount: number | string | { toString(): string } | null | undefined,
  currency: string | null | undefined,
) {
  if (amount === null || amount === undefined || amount === "") return "";
  const numeric = typeof amount === "number" ? amount : Number(amount.toString());
  // Round 6 Part H (I3): a literal 0 is never a meaningful fee in this
  // business (nobody is charging a £0 placement fee) -- it only ever means
  // "not entered yet", same as null, so it's hidden the same way
  // formatMoneyCompact below already treats it. This also protects every
  // truthy-Decimal check elsewhere in the app (`opportunity.estimatedFeeAmount
  // ? …`), since a Prisma Decimal(0) is a non-empty, truthy object/string and
  // those guards alone don't catch it.
  if (Number.isNaN(numeric) || numeric === 0) return "";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: currency ?? "GBP",
      maximumFractionDigits: 0,
    }).format(numeric);
  } catch {
    return `${currency ?? ""} ${numeric.toLocaleString()}`.trim();
  }
}

/**
 * Round 5 Part A item 2 — no "≈" or "~" before a converted amount; Round 9
 * bug 1 removed the "in {currency}" label that used to sit next to it too
 * (see convertedLabel below) — a converted total now reads exactly like a
 * native one, in the one workspace currency, with no extra text.
 */
export function formatConvertedMoney(amount: number, _approx: boolean, currency: string) {
  return formatMoney(amount, currency);
}

/** R6 screen 01 "Assets £2.4bn" / "Fund size £1.2bn" — a short form for large fund-scale figures; never shown as £0 for an unset value. */
export function formatMoneyCompact(
  amount: number | string | { toString(): string } | null | undefined,
  currency: string | null | undefined,
) {
  if (amount === null || amount === undefined || amount === "") return "";
  const numeric = typeof amount === "number" ? amount : Number(amount.toString());
  if (Number.isNaN(numeric) || numeric === 0) return "";
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency: currency ?? "GBP",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(numeric);
  } catch {
    return formatMoney(amount, currency);
  }
}

/**
 * Round 9 bug 1: totals used to read "Fees placed in EUR" whenever any of
 * the underlying records were in a different currency from the workspace's
 * one display currency. The brief asks for the converted figure shown with
 * its symbol only, no "in EUR" text, so this is now a no-op kept only so
 * call sites (which still compute `approx`, e.g. for a tooltip) don't need
 * to change.
 */
export function convertedLabel(label: string, _approx: boolean, _currency: string) {
  return label;
}

export function humanizeEnum(value: string | null | undefined) {
  if (!value) return "";
  return value
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
