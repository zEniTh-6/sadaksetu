import { messages } from "@/messages";
import { Button } from "./Button";
import styles from "./Pagination.module.css";

interface Props {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}

export function Pagination({ page, pageSize, total, onChange }: Props) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <nav className={styles.row} aria-label={messages.pagination.label}>
      <Button
        label={messages.pagination.previous}
        icon="chevronLeft"
        kind="secondary"
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
      />
      <span className={styles.position} aria-current="page">
        {messages.pagination.position(page, pages)}
      </span>
      <Button
        label={messages.pagination.next}
        icon="chevronRight"
        kind="secondary"
        disabled={page >= pages}
        onClick={() => onChange(page + 1)}
      />
    </nav>
  );
}
