import { colors, flags, flagTones, type FlagType } from "@sadaksetu/tokens";
import styles from "./FlagChip.module.css";
import { Icon } from "./Icon";

export function FlagChip({ flag }: { flag: FlagType }) {
  const { label, tone } = flags[flag];
  const { background, border, text, icon } = flagTones[tone];
  return (
    <span
      className={styles.chip}
      style={{
        background: colors[background],
        borderColor: colors[border],
        color: colors[text],
      }}
    >
      <Icon name={icon} size={14} />
      {label}
    </span>
  );
}
