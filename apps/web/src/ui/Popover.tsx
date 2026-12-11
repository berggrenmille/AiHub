import type { ReactElement, ReactNode } from "react";
import { Popover as Primitive } from "radix-ui";
import styles from "./Popover.module.css";
import { cx } from "./cx.ts";

interface PopoverProps {
  /** One button that opens it. */
  trigger: ReactElement;
  /** Names the panel for screen readers. */
  label: string;
  children: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  open?: boolean;
  onOpenChange?(open: boolean): void;
  className?: string;
}

/** A small panel beside its button, for detail that doesn't need a page: how the office is doing, what a cap covers. */
export function Popover({ trigger, label, children, side = "bottom", align = "end", open, onOpenChange, className }: PopoverProps) {
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Trigger asChild>{trigger}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content className={cx(styles.content, className)} side={side} align={align} sideOffset={8} collisionPadding={12} aria-label={label}>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
