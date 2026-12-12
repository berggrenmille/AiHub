import type { Spending } from "@aihub/shared";
import { formatUsd, spendingLine } from "../lib/money.ts";
import styles from "./Money.module.css";
import { cx } from "./cx.ts";

/** An amount of money in the interface's figures: tabular, so a column of them lines up. */
export function MoneyFigure({ usd, className }: { usd: number; className?: string }) {
  return <span className={cx(styles.figure, className)}>{formatUsd(usd)}</span>;
}

interface SpendMeterProps {
  spending: Spending | null | undefined;
  /** The words before the figure. */
  label?: string;
  className?: string;
}

/**
 * Estimated today against the cap: "Estimated today $1.84 / 5.00" and a bar. Renders nothing without
 * spending records, so no figure is ever made up. At the cap the bar turns orange: work waits for
 * the operator to raise it.
 */
export function SpendMeter({ spending, label = "Estimated today", className }: SpendMeterProps) {
  const line = spendingLine(spending);
  if (!line) return null;
  return (
    <span className={cx(styles.meterLine, className)} title={line.label}>
      <span className={styles.lead}>{label}</span>
      <span className={styles.figure}>{line.spent}</span>
      {line.cap !== null && <span className={styles.cap}>/ {line.cap}</span>}
      {line.share !== null && (
        <span
          className={cx(styles.track, line.reached && styles.reached)}
          role="meter"
          aria-label="Estimated today against the daily cap"
          aria-valuemin={0}
          aria-valuemax={spending!.dailyCapUsd!}
          aria-valuenow={Math.min(spending!.todayUsd, spending!.dailyCapUsd!)}
          aria-valuetext={line.label}
        >
          <span className={styles.fill} style={{ width: `${line.share * 100}%` }} />
        </span>
      )}
    </span>
  );
}
