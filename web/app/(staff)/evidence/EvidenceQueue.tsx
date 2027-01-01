"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { formatAge, formatDateTime, formatDay } from "@/lib/format";
import { getWaitingRepairs, type WaitingRepair } from "@/lib/repairs";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { clockText } from "../assign/clockText";
import styles from "./Evidence.module.css";

const { evidence } = messages;

const COLUMNS: Column<WaitingRepair>[] = [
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
    heading: evidence.columns.submitted,
    cell: ({ submittedAt }) => (
      <time dateTime={submittedAt} title={formatDateTime(submittedAt)}>
        {formatAge(submittedAt)}
      </time>
    ),
  },
  {
    heading: evidence.columns.visit,
    cell: ({ ownVisit }) => (
      <span className={styles.strong}>{evidence.visits[ownVisit]}</span>
    ),
  },
];

export function EvidenceQueue() {
  const router = useRouter();
  const { data, error, reload } = useLoad(getWaitingRepairs);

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

  const href = ({ id }: WaitingRepair) => `/evidence/${id}`;
  return (
    <>
      <SectionTitle
        title={evidence.waiting(data.length)}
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
        <EmptyState title={evidence.empty} message={evidence.emptyNote} />
      ) : (
        <DataTable
          caption={evidence.caption}
          columns={COLUMNS}
          rows={data}
          rowKey={({ id }) => String(id)}
          rowHref={href}
          onSelect={(repair) => router.push(href(repair))}
        />
      )}
    </>
  );
}
