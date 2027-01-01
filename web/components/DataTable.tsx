import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./DataTable.module.css";

export interface Column<Row> {
  heading: string;
  cell: (row: Row) => ReactNode;
}

interface Props<Row> {
  caption: string;
  // The first column opens the row, if it can be opened.
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  selectedKey?: string;
  // Opens the row in this page, or on its own page with rowHref.
  onSelect?: (row: Row) => void;
  rowHref?: (row: Row) => string;
}

export function DataTable<Row>({
  caption,
  columns,
  rows,
  rowKey,
  selectedKey,
  onSelect,
  rowHref,
}: Props<Row>) {
  return (
    <div className={styles.frame}>
      <table className={styles.table}>
        <caption className={styles.caption}>{caption}</caption>
        <thead>
          <tr>
            {columns.map(({ heading }) => (
              <th key={heading} scope="col">
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = rowKey(row);
            return (
              <tr
                key={key}
                aria-selected={key === selectedKey}
                className={onSelect && styles.selectable}
                onClick={() => onSelect?.(row)}
              >
                {columns.map(({ heading, cell }, index) => (
                  <td key={heading}>
                    {index > 0 ? (
                      cell(row)
                    ) : !onSelect ? (
                      <div className={styles.open}>{cell(row)}</div>
                    ) : rowHref ? (
                      <Link
                        href={rowHref(row)}
                        className={styles.open}
                        onClick={(event) => event.stopPropagation()}
                      >
                        {cell(row)}
                      </Link>
                    ) : (
                      <button type="button" className={styles.open}>
                        {cell(row)}
                      </button>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
