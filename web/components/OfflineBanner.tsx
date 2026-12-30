import { Icon } from "./Icon";
import styles from "./OfflineBanner.module.css";

export function OfflineBanner({ onRetry }: { onRetry?: () => void }) {
  return (
    <div className={styles.banner} role="status">
      <Icon name="cloudOff" size={20} />
      <span className={styles.message}>
        No connection. Showing the last loaded data.
      </span>
      <button type="button" className={styles.retry} onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}
