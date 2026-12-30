import { colors, statusPills, type IssueStatus } from "@sadaksetu/tokens";
import { Icon } from "./Icon";
import styles from "./StatusPill.module.css";

export function StatusPill({ status }: { status: IssueStatus }) {
  const { label, background, border, text, icon } = statusPills[status];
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
