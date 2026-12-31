"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { formatAge, formatDateTime } from "@/lib/format";
import {
  getPriorities,
  type PriorityIssue,
  type PriorityNames,
} from "@/lib/priorities";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { PriorityPanel } from "./PriorityPanel";
import styles from "./Prioritise.module.css";

const { prioritise } = messages;

function columns(names: PriorityNames): Column<PriorityIssue>[] {
  return [
    {
      heading: prioritise.columns.report,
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
      heading: prioritise.columns.description,
      cell: (issue) => (
        <span className={styles.description}>{issue.description}</span>
      ),
    },
    {
      heading: prioritise.columns.reported,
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
      heading: prioritise.columns.suggested,
      cell: ({ suggestion }) => (
        <>
          <p className={styles.strong}>{names[suggestion.priority]}</p>
          <p>{prioritise.points(suggestion.score)}</p>
        </>
      ),
    },
    {
      heading: prioritise.columns.priority,
      cell: ({ priority }) =>
        priority ? (
          <span className={styles.strong}>{names[priority]}</span>
        ) : (
          prioritise.notSet
        ),
    },
  ];
}

export function PriorityQueue({ page }: { page: number }) {
  const router = useRouter();
  const load = useCallback(() => getPriorities(page), [page]);
  const { data, error, reload, setData } = useLoad(load);
  const [selectedId, setSelectedId] = useState<number | null>(null);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={prioritise.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const goTo = (next: number) => router.push(`/prioritise?page=${next}`);
  const selected = data.issues.find((issue) => issue.id === selectedId);
  const update = (changed: PriorityIssue) =>
    setData({
      ...data,
      issues: data.issues.map((issue) =>
        issue.id === changed.id ? changed : issue,
      ),
    });
  return (
    <>
      <SectionTitle
        title={prioritise.waiting(data.total)}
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
        <EmptyState title={prioritise.empty} message={prioritise.emptyNote} />
      )}
      {data.total > 0 && data.issues.length === 0 && (
        <EmptyState
          title={messages.queue.emptyPage}
          actionLabel={messages.queue.firstPage}
          onAction={() => goTo(1)}
        />
      )}
      {data.issues.length > 0 && (
        <div className={selected ? styles.withPanel : undefined}>
          <div className={styles.list}>
            <DataTable
              caption={prioritise.caption}
              columns={columns(data.priorityNames)}
              rows={data.issues}
              rowKey={(issue) => String(issue.id)}
              selectedKey={selected && String(selected.id)}
              onSelect={(issue) => setSelectedId(issue.id)}
            />
            {data.total > data.pageSize && (
              <Pagination
                page={data.page}
                pageSize={data.pageSize}
                total={data.total}
                onChange={goTo}
              />
            )}
          </div>
          {selected && (
            <div className={styles.panel}>
              <PriorityPanel
                key={selected.id}
                issue={selected}
                names={data.priorityNames}
                onChange={update}
                onReload={reload}
                onClose={() => setSelectedId(null)}
              />
            </div>
          )}
        </div>
      )}
    </>
  );
}
