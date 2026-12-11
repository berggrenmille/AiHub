import type { CSSProperties } from "react";
import type { Look } from "../lib/avatar.ts";
import { Figure } from "../components/office/Figure.tsx";
import styles from "./Face.module.css";
import { cx } from "./cx.ts";

interface FaceProps {
  look: Look;
  /** Width and height in pixels. */
  size?: number;
  /** The person's name, when the face stands without it beside it. Otherwise the face is decorative. */
  label?: string;
  /** Mouth open, for a message they are writing. */
  talking?: boolean;
  className?: string;
}

/** A person's head and shoulders, on a square tinted in their clothing's colour, for lists, headers and the top bar. */
export function Face({ look, size = 32, label, talking = false, className }: FaceProps) {
  return (
    <svg
      className={cx(styles.face, className)}
      viewBox="43 13 54 54"
      width={size}
      height={size}
      style={{ "--face-tint": look.clothing, borderRadius: Math.round(size * 0.28) } as CSSProperties}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <Figure look={look} pose="rest" talking={talking} still />
    </svg>
  );
}
