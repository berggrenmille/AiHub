import type { ReactNode } from "react";
import styles from "./EmptyState.module.css";
import { cx } from "./cx.ts";

interface EmptyStateProps {
  /** What isn't there, as a fact: "No asks". */
  title: ReactNode;
  /** When there will be, or what makes some: "Linus asks here when an order is over 500 kr." */
  detail?: ReactNode;
  /** One way to make some, if the operator can. */
  action?: ReactNode;
  /** A figure or small drawing that belongs to the place, such as the person whose list it is. */
  figure?: ReactNode;
  className?: string;
}

/** What a list says when it is empty: the fact, then when that changes. No cheering. */
export function EmptyState({ title, detail, action, figure, className }: EmptyStateProps) {
  return (
    <div className={cx(styles.empty, className)}>
      {figure && <div className={styles.figure}>{figure}</div>}
      <p className={styles.title}>{title}</p>
      {detail && <p className={styles.detail}>{detail}</p>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
