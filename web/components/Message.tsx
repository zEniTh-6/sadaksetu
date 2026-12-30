import type { IconName } from "@sadaksetu/tokens";
import { Button } from "./Button";
import { Icon } from "./Icon";
import styles from "./Message.module.css";

interface Props {
  kind?: "error" | "info";
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Message({
  kind = "error",
  icon = "error",
  title,
  message,
  actionLabel,
  onAction,
}: Props) {
  return (
    <div
      className={`${styles.box} ${styles[kind]}`}
      role={kind === "error" ? "alert" : "status"}
    >
      <Icon name={icon} size={20} />
      <div className={styles.texts}>
        <p className={styles.title}>{title}</p>
        {message && <p className={styles.message}>{message}</p>}
        {actionLabel && (
          <Button label={actionLabel} kind="secondary" onClick={onAction} />
        )}
      </div>
    </div>
  );
}
