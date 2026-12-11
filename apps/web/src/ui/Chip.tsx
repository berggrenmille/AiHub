import type { ReactNode } from "react";
import styles from "./Chip.module.css";
import { cx } from "./cx.ts";

interface ChipProps {
  children: ReactNode;
  /** tag: the dark label a pod wears with its mandate's name. plain: a quiet grey one, for a fact such as a model. */
  tone?: "tag" | "plain";
  className?: string;
}

/** A short label on something, such as the mandate a person holds. */
export function Chip({ children, tone = "tag", className }: ChipProps) {
  return <span className={cx(styles.chip, styles[tone], className)}>{children}</span>;
}
