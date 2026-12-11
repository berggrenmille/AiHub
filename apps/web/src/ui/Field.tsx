import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type TextareaHTMLAttributes } from "react";
import styles from "./Field.module.css";
import { cx } from "./cx.ts";

interface FieldProps {
  label: ReactNode;
  /** A fact about what to enter, such as the unit or the limit. */
  hint?: ReactNode;
  /** Replaces the hint when what was entered can't be used. */
  error?: ReactNode;
  /** The control, given the field's ID and descriptions. */
  children(control: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }): ReactNode;
  className?: string;
}

/** A label, a control under it, and a hint or error under that, wired for screen readers. */
export function Field({ label, hint, error, children, className }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error ?? hint;
  return (
    <div className={cx(styles.field, className)}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      {children({ id, "aria-describedby": note ? noteId : undefined, "aria-invalid": error ? true : undefined })}
      {note && (
        <p id={noteId} className={cx(styles.note, error ? styles.error : undefined)}>
          {note}
        </p>
      )}
    </div>
  );
}

/** A one-line text box, for use inside a Field. */
export function TextInput({ className, ref, ...rest }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cx(styles.input, className)} {...rest} />;
}

/** A text box for several lines, for use inside a Field. */
export function TextArea({ className, ref, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={cx(styles.input, styles.area, className)} {...rest} />;
}
