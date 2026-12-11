import type { ReactElement, ReactNode } from "react";
import { DropdownMenu as Primitive } from "radix-ui";
import styles from "./Menu.module.css";
import { cx } from "./cx.ts";

export interface MenuItem {
  id: string;
  label: ReactNode;
  onSelect(): void;
  disabled?: boolean;
  /** Takes something away, such as "Let Hugo go". Drawn apart from the rest. */
  destructive?: boolean;
}

interface MenuProps {
  /** One button that opens it. */
  trigger: ReactElement;
  items: MenuItem[];
  align?: "start" | "center" | "end";
}

/** A short list of actions behind a button. Arrow keys move, Enter picks, Escape closes. */
export function Menu({ trigger, items, align = "end" }: MenuProps) {
  return (
    <Primitive.Root>
      <Primitive.Trigger asChild>{trigger}</Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content className={styles.content} align={align} sideOffset={6} collisionPadding={12}>
          {items.map((item, index) => {
            const before = items[index - 1];
            return (
              <MenuEntry key={item.id} item={item} separated={Boolean(item.destructive && before && !before.destructive)} />
            );
          })}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

function MenuEntry({ item, separated }: { item: MenuItem; separated: boolean }): ReactNode {
  return (
    <>
      {separated && <Primitive.Separator className={styles.separator} />}
      <Primitive.Item className={cx(styles.item, item.destructive && styles.destructive)} disabled={item.disabled} onSelect={item.onSelect}>
        {item.label}
      </Primitive.Item>
    </>
  );
}
