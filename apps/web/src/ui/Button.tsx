import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import styles from "./Button.module.css";
import { cx } from "./cx.ts";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one action a place is for. secondary: the others. quiet: text only, for a row's own action. */
  variant?: "primary" | "secondary" | "quiet";
  size?: "s" | "m";
  /** Shown before the label, such as an icon. */
  leading?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

/** A button that says what happens: "Send", "Order for 612 kr". */
export function Button({ variant = "secondary", size = "m", leading, className, children, type = "button", ...rest }: ButtonProps) {
  return (
    <button type={type} className={cx(styles.button, styles[variant], styles[size], className)} {...rest}>
      {leading}
      {children}
    </button>
  );
}
