import styles from "./Badge.module.css";
import { cx } from "./cx.ts";

interface BadgeProps {
  count: number;
  /** What the count means, for screen readers: "2 wait for you". */
  label: string;
  /** ask: things that wait for the operator, in the one orange. neutral: anything else, such as unread messages. */
  tone?: "ask" | "neutral";
  className?: string;
}

/** A count beside a place or a person. Shows nothing at zero. */
export function Badge({ count, label, tone = "neutral", className }: BadgeProps) {
  if (count <= 0) return null;
  return (
    <span className={cx(styles.badge, styles[tone], className)}>
      <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
      <span className={styles.hidden}>{label}</span>
    </span>
  );
}
