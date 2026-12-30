import type { IconName } from "@sadaksetu/tokens";
import { Button } from "./Button";
import styles from "./EmptyState.module.css";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";

interface Props {
  // Only "empty" has the trees.
  kind?: "empty" | "error" | "loading";
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  kind = "empty",
  title,
  message,
  icon = "park",
  actionLabel,
  onAction,
}: Props) {
  return (
    <div className={styles.wrapper}>
      <div
        className={`${styles.panel} ${kind === "error" ? styles.error : ""}`}
        role={kind === "error" ? "alert" : "status"}
      >
        <span className={styles.circle}>
          {kind === "loading" ? (
            <span className={styles.spinner} />
          ) : (
            <Icon name={kind === "error" ? "error" : icon} size={20} />
          )}
        </span>
        <p className={styles.title}>{title}</p>
        {message && <p className={styles.message}>{message}</p>}
        {actionLabel && <Button label={actionLabel} onClick={onAction} />}
      </div>
      {kind === "empty" && <Illustration />}
    </div>
  );
}
