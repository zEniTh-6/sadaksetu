import type { ReactNode } from "react";
import styles from "./SectionTitle.module.css";

interface Props {
  title: string;
  note?: string;
  actions?: ReactNode;
}

export function SectionTitle({ title, note, actions }: Props) {
  return (
    <div className={styles.section}>
      <div>
        <h2 className={styles.title}>{title}</h2>
        {note && <p className={styles.note}>{note}</p>}
      </div>
      {actions}
    </div>
  );
}
