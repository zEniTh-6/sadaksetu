import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./NumberCard.module.css";

interface Props {
  label: string;
  value: number;
  note?: string;
  // The list behind the number.
  href: string;
}

export function NumberCard({ label, value, note, href }: Props) {
  return (
    <Link href={href} className={styles.card}>
      <span className={styles.value}>{value}</span>
      <span className={styles.label}>{label}</span>
      {note && <span className={styles.note}>{note}</span>}
    </Link>
  );
}

export function NumberRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
