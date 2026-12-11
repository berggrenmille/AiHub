import type { ReactElement, ReactNode } from "react";
import { Tooltip as Primitive } from "radix-ui";
import styles from "./Tooltip.module.css";

interface TooltipProps {
  /** What the tooltip says: a fact the trigger doesn't show, not a repeat of its label. */
  content: ReactNode;
  side?: "top" | "right" | "bottom" | "left";
  /** One focusable element, such as a button. */
  children: ReactElement;
}

/** A short line beside a control on hover and on keyboard focus. Needs a TooltipProvider above it (UiProvider). */
export function Tooltip({ content, side = "bottom", children }: TooltipProps) {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{children}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content className={styles.content} side={side} sideOffset={6} collisionPadding={8}>
          {content}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

export const TooltipProvider = Primitive.Provider;
