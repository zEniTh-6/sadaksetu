"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { formatAge, formatDateTime } from "@/lib/format";
import { getRejections, type RejectionToDecide } from "@/lib/rejections";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "../evidence/Evidence.module.css";
import { NotLoaded } from "../NotLoaded";
import { RefreshButton } from "../RefreshButton";

const { rejections } = messages;

const COLUMNS: Column<RejectionToDecide>[] = [
  {
    heading: rejections.columns.report,
    cell: ({ thumbnailUrl, reference }) => (
      <>
        <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
        {reference}
      </>
    ),
  },
  {
    heading: rejections.columns.reason,
    cell: ({ closure }) => (
      <span className={styles.short}>{closure?.reason}</span>
    ),
  },
  {
    heading: rejections.columns.details,
    cell: ({ details }) => <span className={styles.short}>{details}</span>,
  },
  {
    heading: rejections.columns.waiting,
    cell: ({ waitingSince }) => (
      <>
        <p>{formatDateTime(waitingSince)}</p>
        <p>{formatAge(waitingSince)}</p>
      </>
    ),
  },
];

const hrefOf = ({ id }: RejectionToDecide) => `/rejections/${id}`;

export function RejectionList() {
  const router = useRouter();
  const { data, error, reload } = useLoad(getRejections);
  if (!data) {
    return (
      <NotLoaded title={rejections.listFailed} error={error} onRetry={reload} />
    );
  }
  return (
    <>
      <SectionTitle
        title={rejections.waiting(data.length)}
        actions={<RefreshButton onClick={reload} />}
      />
      {data.length === 0 ? (
        <EmptyState title={rejections.empty} message={rejections.emptyNote} />
      ) : (
        <DataTable
          caption={rejections.title}
          columns={COLUMNS}
          rows={data}
          rowKey={({ id }) => String(id)}
          rowHref={hrefOf}
          onSelect={(rejection) => router.push(hrefOf(rejection))}
        />
      )}
    </>
  );
}
