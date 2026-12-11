import { Select as Primitive } from "radix-ui";
import { Icon } from "../components/Icon.tsx";
import styles from "./Select.module.css";
import { cx } from "./cx.ts";

export interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps {
  value: string;
  onValueChange(value: string): void;
  options: SelectOption[];
  /** Names it for screen readers when no label is wired to `id`. */
  label?: string;
  id?: string;
  "aria-describedby"?: string;
  disabled?: boolean;
  className?: string;
}

/** Pick one of a short list, such as a model. Type to jump; arrow keys move. */
export function Select({ value, onValueChange, options, label, id, disabled, className, ...rest }: SelectProps) {
  return (
    <Primitive.Root value={value} onValueChange={onValueChange} disabled={disabled}>
      <Primitive.Trigger id={id} className={cx(styles.trigger, className)} aria-label={label} aria-describedby={rest["aria-describedby"]}>
        <Primitive.Value />
        <Primitive.Icon className={styles.icon}>
          <Icon name="chevron" size={14} />
        </Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Content className={styles.content} position="popper" sideOffset={4} collisionPadding={12}>
          <Primitive.Viewport className={styles.viewport}>
            {options.map((option) => (
              <Primitive.Item key={option.value} value={option.value} className={styles.item}>
                <Primitive.ItemText>{option.label}</Primitive.ItemText>
                <Primitive.ItemIndicator className={styles.check}>
                  <Icon name="check" size={14} />
                </Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
