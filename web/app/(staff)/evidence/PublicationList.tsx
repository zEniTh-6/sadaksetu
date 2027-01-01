"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { DataTable, type Column } from "@/components/DataTable";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import type { IssueSummary } from "@/lib/issues";
import { getRepairsToPublish } from "@/lib/publication";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "./Evidence.module.css";

const { evidence, publishing } = messages;

const COLUMNS: Column<IssueSummary>[] = [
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
];

// Approved repairs that citizens cannot see a photo of yet. Shown only if there
// are any.
export function PublicationList() {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const load = useCallback(() => getRepairsToPublish(page), [page]);
  const { data, error, reload } = useLoad(load);
  if (error) {
    return (
      <Message
        title={publishing.list.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data?.total) {
    return null;
  }
  const hrefOf = ({ id }: IssueSummary) => `/evidence/${id}`;
  return (
    <>
      <SectionTitle title={publishing.list.title} note={publishing.list.note} />
      <DataTable
        caption={publishing.list.title}
        columns={COLUMNS}
        rows={data.issues}
        rowKey={({ id }) => String(id)}
        rowHref={hrefOf}
        onSelect={(row) => router.push(hrefOf(row))}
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
