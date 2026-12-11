import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";
import styles from "./IconButton.module.css";
import { Tooltip } from "./Tooltip.tsx";
import { cx } from "./cx.ts";

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> {
  /** What the button does, read by screen readers and shown as its tooltip. */
  label: string;
  /** The icon, decorative. */
  children: ReactNode;
  size?: "s" | "m";
  /** Leave the tooltip off where the label is already on screen beside it. */
  noTooltip?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** A square button with an icon and no visible text. Its label is its tooltip. */
export function IconButton({ label, children, size = "m", noTooltip = false, className, type = "button", ...rest }: IconButtonProps) {
  const button = (
    <button type={type} aria-label={label} className={cx(styles.button, styles[size], className)} {...rest}>
      {children}
    </button>
  );
  return noTooltip ? button : <Tooltip content={label}>{button}</Tooltip>;
}
