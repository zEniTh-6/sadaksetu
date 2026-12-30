import type { IconName } from "@sadaksetu/tokens";
import type { ComponentProps } from "react";
import styles from "./Button.module.css";
import { Icon } from "./Icon";

interface Props extends Omit<ComponentProps<"button">, "children"> {
  label: string;
  kind?: "primary" | "secondary" | "positive" | "danger";
  icon?: IconName;
  loading?: boolean;
}

export function Button({
  label,
  kind = "primary",
  icon,
  loading = false,
  disabled = false,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      {...rest}
      className={`${styles.button} ${styles[kind]}`}
      disabled={disabled || loading}
      aria-busy={loading}
    >
      {loading ? (
        <span className={styles.spinner} />
      ) : (
        icon && (
          <span className={styles.icon}>
            <Icon name={icon} size={16} />
          </span>
        )
      )}
      {label}
    </button>
  );
}
