import type { IconName } from "@sadaksetu/tokens";
import { Icon } from "./Icon";
import styles from "./Tabs.module.css";

export interface Tab<Key extends string> {
  key: Key;
  label: string;
  icon?: IconName;
}

interface Props<Key extends string> {
  label: string;
  tabs: Tab<Key>[];
  selected: Key;
  onSelect: (key: Key) => void;
}

// These filter the list below them, so they are toggle buttons, not ARIA tabs.
export function Tabs<Key extends string>({
  label,
  tabs,
  selected,
  onSelect,
}: Props<Key>) {
  return (
    <div className={styles.row} role="group" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          className={styles.tab}
          aria-pressed={tab.key === selected}
          onClick={() => onSelect(tab.key)}
        >
          {tab.icon && <Icon name={tab.icon} size={14} />}
          {tab.label}
        </button>
      ))}
    </div>
  );
}
