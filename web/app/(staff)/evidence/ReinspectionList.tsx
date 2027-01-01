"use client";

import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/DataTable";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { getReinspections, type ReinspectionToDo } from "@/lib/disputes";
import { formatAge, formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "./Evidence.module.css";

const { disputes, evidence, reinspections } = messages;

const COLUMNS: Column<ReinspectionToDo>[] = [
  {
    heading: evidence.columns.report,
    cell: ({ thumbnailUrl, reference }) => (
      <>
        <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
        {reference}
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
    heading: reinspections.reason,
    cell: ({ reason }) => <span className={styles.short}>{reason}</span>,
  },
  {
    heading: evidence.columns.waiting,
    cell: ({ waitingSince }) => (
      <>
        <p>{disputes.waitingFor.VISIT(formatDateTime(waitingSince))}</p>
        <p>{formatAge(waitingSince)}</p>
      </>
    ),
  },
];

// Resolved repairs that an Admin wants to have checked again. Shown only if
// there are any.
export function ReinspectionList() {
  const router = useRouter();
  const { data, error, reload } = useLoad(getReinspections);
  if (error) {
    return (
      <Message
        title={reinspections.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data?.length) {
    return null;
  }
  const hrefOf = ({ id }: ReinspectionToDo) => `/evidence/${id}`;
  return (
    <>
      <SectionTitle title={reinspections.title} note={reinspections.note} />
      <DataTable
        caption={reinspections.title}
        columns={COLUMNS}
        rows={data}
        rowKey={({ reinspectionId }) => String(reinspectionId)}
        rowHref={hrefOf}
        onSelect={(row) => router.push(hrefOf(row))}
      />
    </>
  );
}
