import { useId, type ReactNode } from "react";
import { Switch as Primitive } from "radix-ui";
import styles from "./Switch.module.css";
import { cx } from "./cx.ts";

interface SwitchProps {
  checked: boolean;
  onCheckedChange(checked: boolean): void;
  /** What turns on, as a label beside it: "Web search". */
  label: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** On or off, with its label beside it. Space toggles it. */
export function Switch({ checked, onCheckedChange, label, disabled, className }: SwitchProps) {
  const id = useId();
  return (
    <span className={cx(styles.wrap, className)}>
      <Primitive.Root id={id} className={styles.root} checked={checked} onCheckedChange={onCheckedChange} disabled={disabled}>
        <Primitive.Thumb className={styles.thumb} />
      </Primitive.Root>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
    </span>
  );
}
