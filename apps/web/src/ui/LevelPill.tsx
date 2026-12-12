import { AUTHORITY_LEVELS, type AuthorityLevel } from "@aihub/shared";
import styles from "./LevelPill.module.css";
import { cx } from "./cx.ts";

const NAMES: Record<AuthorityLevel, string> = { watch: "Watch", prepare: "Prepare", act: "Act", spend: "Spend" };

/** What each level lets the holder do, for the tooltip and screen readers. */
export const LEVEL_MEANING: Record<AuthorityLevel, string> = {
  watch: "Reads and tells you",
  prepare: "Drafts, sorts and files, with an undo",
  act: "Sends and changes things that reach other people",
  spend: "Legacy level · payments unavailable",
};

/** A mandate's level: its name, and four steps with those up to it filled, so the rank reads at a glance. */
export function LevelPill({ level, className }: { level: AuthorityLevel; className?: string }) {
  const rank = AUTHORITY_LEVELS.indexOf(level);
  return (
    <span className={cx(styles.pill, className)} title={LEVEL_MEANING[level]} aria-label={`${NAMES[level]} level: ${LEVEL_MEANING[level]}`}>
      <span className={styles.steps} aria-hidden="true">
        {AUTHORITY_LEVELS.map((step, index) => (
          <span key={step} className={cx(styles.step, index <= rank && styles.on)} />
        ))}
      </span>
      <span aria-hidden="true">{NAMES[level]}</span>
    </span>
  );
}
