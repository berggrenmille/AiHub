import type { ReactNode } from "react";
import { Dialog as Primitive } from "radix-ui";
import { Icon } from "../components/Icon.tsx";
import styles from "./Dialog.module.css";
import { IconButton } from "./IconButton.tsx";
import { cx } from "./cx.ts";

interface DialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** The dialog's heading, read when it opens. */
  title: ReactNode;
  /** A fact the heading leaves out, read after it. */
  description?: ReactNode;
  children?: ReactNode;
  /** Buttons at the bottom, the main one last. */
  footer?: ReactNode;
  /** centre: a question to answer. side: a panel along the right edge, such as a person. */
  placement?: "centre" | "side";
  className?: string;
}

/**
 * A modal over the page: focus moves into it and stays there, Escape and the close button close it,
 * and focus goes back to what opened it. The side placement is the drawer.
 */
export function Dialog({ open, onOpenChange, title, description, children, footer, placement = "centre", className }: DialogProps) {
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className={styles.overlay} />
        <Primitive.Content className={cx(styles.content, styles[placement], className)} {...(description ? {} : { "aria-describedby": undefined })}>
          <header className={styles.head}>
            <div className={styles.headText}>
              <Primitive.Title className={styles.title}>{title}</Primitive.Title>
              {description && <Primitive.Description className={styles.description}>{description}</Primitive.Description>}
            </div>
            <Primitive.Close asChild>
              <IconButton label="Close" size="s" noTooltip>
                <Icon name="close" size={16} />
              </IconButton>
            </Primitive.Close>
          </header>
          {children && <div className={styles.body}>{children}</div>}
          {footer && <footer className={styles.foot}>{footer}</footer>}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

/** The side placement of a dialog: a panel along the right edge. */
export function Drawer(props: Omit<DialogProps, "placement">) {
  return <Dialog {...props} placement="side" />;
}
