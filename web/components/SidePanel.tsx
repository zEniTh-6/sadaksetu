import type { ReactNode } from "react";
import { messages } from "@/messages";
import { Icon } from "./Icon";
import styles from "./SidePanel.module.css";

interface Props {
  title: string;
  note?: string;
  onClose: () => void;
  // The buttons at the bottom, main action first.
  actions?: ReactNode;
  children: ReactNode;
}

export function SidePanel({ title, note, onClose, actions, children }: Props) {
  return (
    <aside className={styles.panel} aria-label={title}>
      <header className={styles.header}>
        <div>
          <h2 className={styles.title}>{title}</h2>
          {note && <p className={styles.note}>{note}</p>}
        </div>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label={messages.common.close}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className={styles.body}>{children}</div>
      {actions && <footer className={styles.actions}>{actions}</footer>}
    </aside>
  );
}

export function Detail({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.detail}>
      <span className={styles.label}>{label}</span>
      <div>{children}</div>
    </div>
  );
}
