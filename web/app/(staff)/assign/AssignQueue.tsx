"use client";

import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { getAssignQueue, type AssignQueueIssue } from "@/lib/assignments";
import { formatAge, formatDateTime, formatDay } from "@/lib/format";
import type { PriorityNames } from "@/lib/priorities";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "./Assign.module.css";
import { clockText } from "./clockText";

const { assign } = messages;

function columns(names: PriorityNames): Column<AssignQueueIssue>[] {
  return [
    {
      heading: assign.columns.report,
      cell: (issue) => (
        <>
          <IssueImage
            path={issue.thumbnailUrl}
            description=""
            size="thumbnail"
          />
          {issue.reference}
        </>
      ),
    },
    {
      heading: assign.columns.description,
      cell: (issue) => (
        <span className={styles.short}>{issue.description}</span>
      ),
    },
    {
      heading: assign.columns.reported,
      cell: (issue) => (
        <time
          dateTime={issue.createdAt}
          title={formatDateTime(issue.createdAt)}
        >
          {formatAge(issue.createdAt)}
        </time>
      ),
    },
    {
      heading: assign.columns.priority,
      cell: ({ priority }) => (
        <span className={styles.strong}>{names[priority]}</span>
      ),
    },
    {
      heading: assign.columns.contractor,
      cell: ({ job }) => job?.contractor.companyName ?? assign.notAssigned,
    },
    {
      heading: assign.columns.deadline,
      cell: ({ job }) =>
        job && (
          <>
            <p>{formatDay(job.deadline)}</p>
            <p>{clockText(job)}</p>
          </>
        ),
    },
  ];
}

export function AssignQueue({ page }: { page: number }) {
  const router = useRouter();
  const load = useCallback(() => getAssignQueue(page), [page]);
  const { data, error, reload } = useLoad(load);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={assign.listFailed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const goTo = (next: number) => router.push(`/assign?page=${next}`);
  const href = (issue: AssignQueueIssue) => `/assign/${issue.id}?page=${page}`;
  return (
    <>
      <SectionTitle
        title={assign.waiting(data.total)}
        actions={
          <Button
            label={messages.queue.refresh}
            icon="refresh"
            kind="secondary"
            onClick={reload}
          />
        }
      />
      {data.total === 0 && (
        <EmptyState title={assign.empty} message={assign.emptyNote} />
      )}
      {data.total > 0 && data.issues.length === 0 && (
        <EmptyState
          title={messages.queue.emptyPage}
          actionLabel={messages.queue.firstPage}
          onAction={() => goTo(1)}
        />
      )}
      {data.issues.length > 0 && (
        <DataTable
          caption={assign.caption}
          columns={columns(data.priorityNames)}
          rows={data.issues}
          rowKey={(issue) => String(issue.id)}
          rowHref={href}
          onSelect={(issue) => router.push(href(issue))}
        />
      )}
      {data.issues.length > 0 && data.total > data.pageSize && (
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
