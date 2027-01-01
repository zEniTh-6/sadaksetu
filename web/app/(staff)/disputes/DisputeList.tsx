"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { Tabs } from "@/components/Tabs";
import {
  getDecidedDisputes,
  getOpenDisputes,
  type DecidedDispute,
  type OpenDispute,
} from "@/lib/disputes";
import { formatAge, formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "../evidence/Evidence.module.css";

const { disputes } = messages;

type Dispute = OpenDispute | DecidedDispute;

const COLUMNS: Column<Dispute>[] = [
  {
    heading: disputes.columns.report,
    cell: ({ thumbnailUrl, reference }) => (
      <>
        <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
        {reference}
      </>
    ),
  },
  {
    heading: disputes.columns.description,
    cell: ({ description }) => (
      <span className={styles.short}>{description}</span>
    ),
  },
  {
    heading: disputes.columns.answers,
    cell: ({ counts }) => (
      <>
        <p className={styles.strong}>{disputes.notFixed(counts.notFixed)}</p>
        <p>{disputes.otherAnswers(counts)}</p>
      </>
    ),
  },
];

const OPEN_COLUMNS: Column<OpenDispute>[] = [
  ...COLUMNS,
  {
    heading: disputes.columns.waiting,
    cell: ({ waitingFor, waitingSince }) => (
      <>
        <p>{disputes.waitingFor[waitingFor](formatDateTime(waitingSince))}</p>
        <p>{formatAge(waitingSince)}</p>
      </>
    ),
  },
];

const DECIDED_COLUMNS: Column<DecidedDispute>[] = [
  ...COLUMNS,
  {
    heading: disputes.columns.decision,
    cell: ({ decision, decidedAt, hasLaterAnswer }) => (
      <>
        <p className={styles.strong}>{disputes.decisions[decision]}</p>
        <p>{formatDateTime(decidedAt)}</p>
        {hasLaterAnswer && <p>{disputes.laterAnswer}</p>}
      </>
    ),
  },
];

export function DisputeList() {
  const [show, setShow] = useState<"open" | "decided">("open");
  return (
    <>
      <Tabs
        label={disputes.show}
        tabs={[
          { key: "open", label: disputes.open },
          { key: "decided", label: disputes.decided },
        ]}
        selected={show}
        onSelect={setShow}
      />
      {show === "open" ? <OpenList /> : <DecidedList />}
    </>
  );
}

function OpenList() {
  const { data, error, reload } = useLoad(getOpenDisputes);
  if (!data || error) {
    return <NotLoaded error={error} onRetry={reload} />;
  }
  return (
    <>
      <SectionTitle
        title={disputes.waiting(data.length)}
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
        <EmptyState title={disputes.empty} message={disputes.emptyNote} />
      ) : (
        <DisputeTable
          caption={disputes.caption}
          columns={OPEN_COLUMNS}
          rows={data}
        />
      )}
    </>
  );
}

function DecidedList() {
  const [page, setPage] = useState(1);
  const load = useCallback(() => getDecidedDisputes(page), [page]);
  const { data, error, reload } = useLoad(load);
  if (!data || error) {
    return <NotLoaded error={error} onRetry={reload} />;
  }
  if (data.total === 0) {
    return <EmptyState title={disputes.noneDecided} />;
  }
  return (
    <>
      <DisputeTable
        caption={disputes.decidedCaption}
        columns={DECIDED_COLUMNS}
        rows={data.disputes}
      />
      {data.total > data.pageSize && (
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

function NotLoaded({
  error,
  onRetry,
}: {
  error: string | undefined;
  onRetry: () => void;
}) {
  return error ? (
    <EmptyState
      kind="error"
      title={disputes.listFailed}
      message={error}
      actionLabel={messages.common.retry}
      onAction={onRetry}
    />
  ) : (
    <EmptyState kind="loading" title={messages.common.loading} />
  );
}

interface TableProps<Row extends Dispute> {
  caption: string;
  columns: Column<Row>[];
  rows: Row[];
}

function DisputeTable<Row extends Dispute>(table: TableProps<Row>) {
  const router = useRouter();
  const hrefOf = ({ id }: Row) => `/disputes/${id}`;
  return (
    <DataTable
      {...table}
      rowKey={({ id }) => String(id)}
      rowHref={hrefOf}
      onSelect={(dispute) => router.push(hrefOf(dispute))}
    />
  );
}
