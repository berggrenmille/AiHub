// Money as the top bar and the ledger show it. Model costs are small, so cents matter; a cap is a
// round figure and reads without its symbol beside the amount it bounds ("$1.84 / 5.00").

import type { Spending } from "@aihub/shared";

/** "$1.84". A cost above zero that rounds to nothing reads "<$0.01", so a run never looks free when it wasn't. */
export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount)) return "–";
  if (amount > 0 && amount < 0.005) return "<$0.01";
  const sign = amount < 0 ? "−" : "";
  const value = Math.abs(amount);
  return `${sign}$${value >= 1000 ? Math.round(value).toLocaleString("en-US") : value.toFixed(2)}`;
}

/** A cap beside an amount: "5.00", or "20" when it is whole and large. */
export function formatCap(cap: number): string {
  return cap >= 100 && Number.isInteger(cap) ? cap.toLocaleString("en-US") : cap.toFixed(2);
}

/** How much of the cap is used, from 0 to 1, or null without a cap. */
export function capShare(spent: number, cap: number | null): number | null {
  if (cap === null || !(cap > 0)) return null;
  return Math.min(1, Math.max(0, spent / cap));
}

/**
 * What the top bar says about money, or null when the daemon sends nothing about it. No figure is
 * made up: without spending records there is no money on screen.
 */
export function spendingLine(spending: Spending | null | undefined): { spent: string; cap: string | null; share: number | null; reached: boolean; label: string } | null {
  if (!spending) return null;
  const share = capShare(spending.todayUsd, spending.dailyCapUsd);
  const reached = spending.dailyCapUsd !== null && spending.dailyCapUsd > 0 && spending.todayUsd >= spending.dailyCapUsd;
  const spent = formatUsd(spending.todayUsd);
  const cap = spending.dailyCapUsd === null ? null : formatCap(spending.dailyCapUsd);
  const label = cap === null ? `Estimated today ${spent}, no daily cap` : `Estimated today ${spent} of the ${formatUsd(spending.dailyCapUsd!)} daily cap${reached ? ", reached" : ""}`;
  return { spent, cap, share, reached, label };
}
