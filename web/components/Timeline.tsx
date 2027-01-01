import type { IconName } from "@sadaksetu/tokens";
import { Icon } from "./Icon";
import styles from "./Timeline.module.css";

export interface TimelineStep {
  title: string;
  time: string;
  text?: string | null;
  icon?: IconName;
}

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className={styles.steps}>
      {steps.map(({ title, time, text, icon = "check" }, index) => (
        <li key={`${index} ${title}`} className={styles.step}>
          <span className={styles.dot}>
            <Icon name={icon} size={14} />
          </span>
          <div>
            <p className={styles.title}>{title}</p>
            <p className={styles.time}>{time}</p>
            {text && <p>{text}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
