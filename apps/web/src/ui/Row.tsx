import type { ReactNode } from "react";
import styles from "./Row.module.css";
import { cx } from "./cx.ts";

interface RowProps {
  /** A time, a face or an icon at the start. */
  leading?: ReactNode;
  children: ReactNode;
  /** A fact beside the text, such as a cost. Right-aligned. */
  meta?: ReactNode;
  /** One action at the end, such as "Undo". Kept outside the row's own button. */
  trailing?: ReactNode;
  /** Makes the row's main part a button, such as opening the person. */
  onClick?(): void;
  /** For a clickable row: what clicking does, if the text alone doesn't say. */
  label?: string;
  className?: string;
}

/** One line of a list or ledger, separated from the next by a rule. */
export function Row({ leading, children, meta, trailing, onClick, label, className }: RowProps) {
  const body = (
    <>
      {leading && <span className={styles.leading}>{leading}</span>}
      <span className={styles.text}>{children}</span>
      {meta !== undefined && <span className={styles.meta}>{meta}</span>}
    </>
  );
  return (
    <div className={cx(styles.row, className)}>
      {onClick ? (
        <button type="button" className={styles.main} onClick={onClick} aria-label={label}>
          {body}
        </button>
      ) : (
        <span className={styles.main}>{body}</span>
      )}
      {trailing && <span className={styles.trailing}>{trailing}</span>}
    </div>
  );
}
