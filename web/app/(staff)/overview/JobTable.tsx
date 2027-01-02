import { useRouter } from "next/navigation";
import { DataTable, type Column } from "@/components/DataTable";
import { IssueImage } from "@/components/IssueImage";
import { formatDateTime, formatDay } from "@/lib/format";
import type { OpenJob } from "@/lib/overview";
import { messages } from "@/messages";
import { clockText } from "../assign/clockText";
import { LateArrival } from "../LateArrival";
import styles from "../evidence/Evidence.module.css";

const { lists } = messages;

const COLUMNS: Column<OpenJob>[] = [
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
    heading: lists.columns.priority,
    cell: ({ priorityName }) => priorityName,
  },
  {
    heading: lists.columns.deadline,
    cell: (job) => (
      <>
        <p>{formatDay(job.deadline)}</p>
        <p>{clockText(job)}</p>
        <LateArrival times={job.lateArrival} />
      </>
    ),
  },
  {
    heading: lists.columns.work,
    cell: ({ startedAt }) =>
      startedAt ? lists.started(formatDateTime(startedAt)) : lists.notStarted,
  },
  {
    heading: lists.columns.contractor,
    cell: ({ contractor }) => contractor.companyName,
  },
  {
    heading: lists.columns.officer,
    cell: ({ officer }) => (
      <>
        <p>{officer.fullName}</p>
        {!officer.isActive && <p>{lists.needsOfficer}</p>}
      </>
    ),
  },
];

const hrefOf = ({ id }: OpenJob) => `/escalations/${id}`;

export function JobTable({
  caption,
  jobs,
}: {
  caption: string;
  jobs: OpenJob[];
}) {
  const router = useRouter();
  return (
    <DataTable
      caption={caption}
      columns={COLUMNS}
      rows={jobs}
      rowKey={({ id }) => String(id)}
      rowHref={hrefOf}
      onSelect={(job) => router.push(hrefOf(job))}
    />
  );
}
