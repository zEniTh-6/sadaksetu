"use client";

import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { formatDateTime, formatDay } from "@/lib/format";
import { getOverdueJobs, type OverdueJob } from "@/lib/overdueJobs";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useRefresh } from "@/session/UnreadProvider";
import { clockText } from "../assign/clockText";

const { assign, overview } = messages;

const COLUMNS: Column<OverdueJob>[] = [
  {
    heading: assign.columns.report,
    cell: ({ thumbnailUrl, reference }) => (
      <>
        <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
        {reference}
      </>
    ),
  },
  {
    heading: assign.columns.description,
    cell: ({ description }) => description,
  },
  {
    heading: assign.columns.priority,
    cell: ({ priorityName }) => priorityName,
  },
  {
    heading: assign.columns.deadline,
    cell: (job) => (
      <>
        <p>{formatDay(job.deadline)}</p>
        <p>{clockText(job)}</p>
      </>
    ),
  },
  {
    heading: overview.work,
    cell: ({ startedAt }) =>
      startedAt
        ? overview.started(formatDateTime(startedAt))
        : overview.notStarted,
  },
  { heading: overview.contractor, cell: ({ contractor }) => contractor },
  {
    heading: overview.officer,
    cell: ({ officer }) => (
      <>
        <p>{officer.fullName}</p>
        {!officer.isActive && <p>{overview.needsOfficer}</p>}
      </>
    ),
  },
];

export function OverdueJobs() {
  const { data, error, reload, refresh } = useLoad(getOverdueJobs);
  useRefresh(refresh);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={overview.listFailed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }
  return (
    <>
      <SectionTitle
        title={overview.overdue(data.length)}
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
        <EmptyState title={overview.empty} message={overview.emptyNote} />
      ) : (
        <DataTable
          caption={overview.caption}
          columns={COLUMNS}
          rows={data}
          rowKey={({ id }) => String(id)}
        />
      )}
    </>
  );
}
