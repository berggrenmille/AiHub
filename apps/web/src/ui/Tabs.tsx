import type { ReactNode } from "react";
import { Tabs as Primitive } from "radix-ui";
import styles from "./Tabs.module.css";
import { cx } from "./cx.ts";

export interface Tab {
  id: string;
  label: ReactNode;
  content: ReactNode;
}

interface TabsProps {
  tabs: Tab[];
  value: string;
  onValueChange(id: string): void;
  /** Names the tab list for screen readers, such as "Oskar". */
  label: string;
  className?: string;
}

/** Tabs over one place, such as a person's conversation, mandate and ledger. Arrow keys move between them. */
export function Tabs({ tabs, value, onValueChange, label, className }: TabsProps) {
  return (
    <Primitive.Root className={cx(styles.root, className)} value={value} onValueChange={onValueChange}>
      <Primitive.List className={styles.list} aria-label={label}>
        {tabs.map((tab) => (
          <Primitive.Trigger key={tab.id} value={tab.id} className={styles.trigger}>
            {tab.label}
          </Primitive.Trigger>
        ))}
      </Primitive.List>
      {tabs.map((tab) => (
        <Primitive.Content key={tab.id} value={tab.id} className={styles.panel}>
          {tab.content}
        </Primitive.Content>
      ))}
    </Primitive.Root>
  );
}
