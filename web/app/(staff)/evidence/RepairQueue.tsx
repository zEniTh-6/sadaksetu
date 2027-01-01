"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { formatAge, formatDateTime, formatDay } from "@/lib/format";
import type { RepairToDecide, RepairToVisit } from "@/lib/repairs";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { clockText } from "../assign/clockText";
import styles from "./Evidence.module.css";

const { evidence } = messages;

type Repair = RepairToVisit | RepairToDecide;

const COLUMNS: Column<Repair>[] = [
  {
    heading: evidence.columns.report,
    cell: (repair) => (
      <>
        <IssueImage
          path={repair.thumbnailUrl}
          description=""
          size="thumbnail"
        />
        {repair.reference}
      </>
    ),
  },
  {
    heading: evidence.columns.description,
    cell: ({ description }) => (
      <span className={styles.short}>{description}</span>
    ),
  },
  {
    heading: evidence.columns.priority,
    cell: ({ priorityName }) => (
      <span className={styles.strong}>{priorityName}</span>
    ),
  },
  {
    heading: evidence.columns.deadline,
    cell: (repair) => (
      <>
        <p>{formatDay(repair.deadline)}</p>
        <p>{clockText(repair)}</p>
      </>
    ),
  },
  {
    heading: evidence.columns.waiting,
    cell: ({ waitingFor, waitingSince }) => (
      <>
        <p>{evidence.waitingFor[waitingFor](formatDateTime(waitingSince))}</p>
        <p>{formatAge(waitingSince)}</p>
      </>
    ),
  },
];

interface Props<Row extends Repair> {
  load: () => Promise<Row[]>;
  lastColumn: Column<Row>;
  href: string;
  texts: {
    waiting: (total: number) => string;
    empty: string;
    emptyNote: string;
    caption: string;
  };
}

export function RepairQueue<Row extends Repair>({
  load,
  lastColumn,
  href,
  texts,
}: Props<Row>) {
  const router = useRouter();
  const { data, error, reload } = useLoad(load);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={evidence.listFailed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const hrefOf = ({ id }: Row) => `${href}/${id}`;
  return (
    <>
      <SectionTitle
        title={texts.waiting(data.length)}
        actions={
          <Button
            label={messages.queue.refresh}
            icon="refresh"
            kind="secondary"
            onClick={reload}
          />
        }
      />
      {data.length === 0 ? (
        <EmptyState title={texts.empty} message={texts.emptyNote} />
      ) : (
        <DataTable
          caption={texts.caption}
          columns={[...COLUMNS, lastColumn]}
          rows={data}
          rowKey={({ id }) => String(id)}
          rowHref={hrefOf}
          onSelect={(repair) => router.push(hrefOf(repair))}
        />
      )}
    </>
  );
}
