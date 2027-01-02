"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { FlagChip } from "@/components/FlagChip";
import { IssueImage } from "@/components/IssueImage";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import {
  formatAge,
  formatDateTime,
  formatPlace,
  formatSupport,
} from "@/lib/format";
import { getQueue, type QueueIssue } from "@/lib/issues";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "./ReviewQueue.module.css";

const { queue } = messages;

const COLUMNS: Column<QueueIssue>[] = [
  {
    heading: queue.columns.report,
    cell: (issue) => (
      <>
        <IssueImage path={issue.thumbnailUrl} description="" size="thumbnail" />
        {issue.reference}
      </>
    ),
  },
  {
    heading: queue.columns.description,
    cell: (issue) => (
      <>
        <span className={styles.description}>{issue.description}</span>
        {issue.voice?.textState === "UNCHECKED" && (
          <p>{messages.voice.unchecked}</p>
        )}
      </>
    ),
  },
  {
    heading: queue.columns.location,
    cell: (issue) => formatPlace(issue.latitude, issue.longitude),
  },
  {
    heading: queue.columns.reported,
    cell: (issue) => (
      <time dateTime={issue.createdAt} title={formatDateTime(issue.createdAt)}>
        {formatAge(issue.createdAt)}
      </time>
    ),
  },
  {
    heading: queue.columns.state,
    cell: ({ reviewState }) => queue.states[reviewState],
  },
  {
    heading: queue.columns.flags,
    cell: ({ flags }) =>
      flags.length === 0 ? (
        messages.common.none
      ) : (
        <span className={styles.flags}>
          {flags.map((flag) => (
            <FlagChip key={flag.id} flag={flag.type} />
          ))}
        </span>
      ),
  },
  { heading: queue.columns.support, cell: formatSupport },
];

export function ReviewQueue({ page }: { page: number }) {
  const router = useRouter();
  const load = useCallback(() => getQueue(page), [page]);
  const { data, error, reload } = useLoad(load);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={queue.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const goTo = (next: number) => router.push(`/review?page=${next}`);
  const href = (issue: QueueIssue) => `/review/${issue.id}?page=${page}`;
  return (
    <>
      <SectionTitle
        title={queue.waiting(data.total)}
        actions={
          <Button
            label={queue.refresh}
            icon="refresh"
            kind="secondary"
            onClick={reload}
          />
        }
      />
      {data.issues.length > 0 && (
        <DataTable
          caption={queue.caption}
          columns={COLUMNS}
          rows={data.issues}
          rowKey={(issue) => String(issue.id)}
          rowHref={href}
          onSelect={(issue) => router.push(href(issue))}
        />
      )}
      {data.total === 0 && (
        <EmptyState title={queue.empty} message={queue.emptyNote} />
      )}
      {data.total > 0 && data.issues.length === 0 && (
        <EmptyState
          title={queue.emptyPage}
          actionLabel={queue.firstPage}
          onAction={() => goTo(1)}
        />
      )}
      {data.total > data.pageSize && data.issues.length > 0 && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onChange={goTo}
        />
      )}
    </>
  );
}
