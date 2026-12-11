import { useId, type ReactNode } from "react";
import styles from "./Card.module.css";
import { cx } from "./cx.ts";

interface CardProps {
  /** The card's heading: the name of the thing, with a count if it has one. */
  title?: ReactNode;
  /** Beside the heading, such as one action. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A box for something that stands on its own, such as an ask with its buttons. Lists and pages don't need one. */
export function Card({ title, actions, children, className }: CardProps) {
  const id = useId();
  return (
    <section className={cx(styles.card, className)} aria-labelledby={title ? id : undefined}>
      {(title || actions) && (
        <header className={styles.head}>
          {title && (
            <h2 id={id} className={styles.title}>
              {title}
            </h2>
          )}
          {actions && <div className={styles.actions}>{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}
