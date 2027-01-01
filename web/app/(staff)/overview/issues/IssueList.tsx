"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import { formatAge, formatDateTime } from "@/lib/format";
import {
  getIssueList,
  type IssueListName,
  type ListedIssue,
} from "@/lib/overview";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useRefresh } from "@/session/UnreadProvider";
import { NotLoaded } from "../../NotLoaded";
import { RefreshButton } from "../../RefreshButton";
import styles from "../../evidence/Evidence.module.css";

const { lists } = messages;

const COLUMNS: Column<ListedIssue>[] = [
  {
    heading: lists.columns.report,
    cell: ({ thumbnailUrl, reference }) => (
      <>
        <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
        {reference}
      </>
    ),
  },
  {
    heading: lists.columns.description,
    cell: ({ description }) => (
      <span className={styles.short}>{description}</span>
    ),
  },
  {
    heading: lists.columns.status,
    cell: ({ status, closure }) => (
      <StatusPill status={status} closure={closure?.type} />
    ),
  },
  {
    heading: lists.columns.priority,
    cell: ({ priorityName }) => priorityName ?? lists.noPriority,
  },
  {
    heading: lists.columns.since,
    cell: ({ since }) => (
      <>
        <p>{formatAge(since)}</p>
        <p>{formatDateTime(since)}</p>
      </>
    ),
  },
];

// The Admin reads a report through its history. Reviewing stays with Officers.
function hrefOf(list: IssueListName, id: number): string {
  if (list === "WAITING_VISIT") {
    return `/repairs/${id}`;
  }
  return list === "WAITING_RECHECK"
    ? `/disputes/${id}`
    : `/audit-log?issue=${id}`;
}

export function IssueList({ list }: { list: IssueListName }) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const load = useCallback(() => getIssueList(list, page), [list, page]);
  const { data, error, reload, refresh } = useLoad(load);
  useRefresh(refresh);
  if (!data) {
    return <NotLoaded title={lists.failed} error={error} onRetry={reload} />;
  }
  return (
    <>
      <SectionTitle
        title={lists.reports(data.total)}
        actions={<RefreshButton onClick={reload} />}
      />
      {data.issues.length === 0 ? (
        <EmptyState title={lists.empty} message={lists.emptyNote} />
      ) : (
        <DataTable
          caption={lists.reportTitles[list]}
          columns={COLUMNS}
          rows={data.issues}
          rowKey={({ id }) => String(id)}
          rowHref={({ id }) => hrefOf(list, id)}
          onSelect={({ id }) => router.push(hrefOf(list, id))}
        />
      )}
      {(data.total > data.pageSize || page > 1) && (
        <Pagination
          page={data.page}
          pageSize={data.pageSize}
          total={data.total}
          onChange={setPage}
        />
      )}
    </>
  );
}
