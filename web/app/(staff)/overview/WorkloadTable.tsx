import Link from "next/link";
import { DataTable, type Column } from "@/components/DataTable";
import { jobQuery, type JobListName, type Workload } from "@/lib/overview";
import { messages } from "@/messages";
import styles from "../evidence/Evidence.module.css";

const { overview } = messages;

interface Row extends Workload {
  name: string;
}

interface Props {
  people: "officer" | "contractor";
  rows: Row[];
}

const LISTS: [JobListName, string][] = [
  ["OPEN", overview.columns.open],
  ["NOT_STARTED", overview.columns.notStarted],
  ["OVERDUE", overview.columns.overdue],
  ["OVERDUE_PAUSED", overview.columns.overduePaused],
  ["SUBMITTED", overview.columns.submitted],
];

export function WorkloadTable({ people, rows }: Props) {
  const columns: Column<Row>[] = [
    {
      heading: overview.columns[people],
      cell: ({ name, isActive }) => (
        <div>
          <p>{name}</p>
          {!isActive && <p>{overview.inactive}</p>}
        </div>
      ),
    },
    ...LISTS.map(([list, heading]) => ({
      heading,
      cell: ({ id, name, jobs }: Row) => (
        <Link
          href={`/overview/jobs?${jobQuery({ list, [people]: id })}`}
          className={styles.strong}
          aria-label={overview.cell(jobs[list], heading, name)}
        >
          {jobs[list]}
        </Link>
      ),
    })),
  ];
  return (
    <DataTable
      caption={people === "officer" ? overview.officers : overview.contractors}
      columns={columns}
      rows={rows}
      rowKey={({ id }) => String(id)}
    />
  );
}
