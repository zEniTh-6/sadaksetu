import {
  colors,
  closurePills,
  statusPills,
  type ClosureType,
  type IssueStatus,
} from "@sadaksetu/tokens";
import { Icon } from "./Icon";
import styles from "./StatusPill.module.css";

interface Props {
  status: IssueStatus;
  // A closed report keeps its status, but the pill says how it ended.
  closure?: ClosureType;
}

export function StatusPill({ status, closure }: Props) {
  const { label, background, border, text, icon } = closure
    ? closurePills[closure]
    : statusPills[status];
  return (
    <span
      className={styles.pill}
      style={{
        background: colors[background],
        borderColor: colors[border],
        color: colors[text],
      }}
    >
      {icon && <Icon name={icon} size={14} />}
      {label}
    </span>
  );
}
