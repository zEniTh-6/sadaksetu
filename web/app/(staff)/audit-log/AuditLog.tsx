"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { getAuditLog, type AuditEntry, type AuditFilter } from "@/lib/auditLog";
import { formatDateTime } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { NotLoaded } from "../NotLoaded";
import styles from "../evidence/Evidence.module.css";
import { describeActor, describeChange, describeSubject } from "./describe";
import { ExportDialog } from "./ExportDialog";
import { Filters } from "./Filters";

const { auditLog } = messages;

const COLUMNS: Column<AuditEntry>[] = [
  { heading: auditLog.columns.time, cell: ({ at }) => formatDateTime(at) },
  { heading: auditLog.columns.person, cell: describeActor },
  {
    heading: auditLog.columns.action,
    cell: ({ action }) => auditLog.actions[action],
  },
  {
    heading: auditLog.columns.about,
    cell: (entry) => (
      <>
        {entry.issueId !== null && (
          <p>
            <Link
              href={`/audit-log?issue=${entry.issueId}`}
              className={styles.strong}
            >
              {entry.reference}
            </Link>
          </p>
        )}
        <p>{describeSubject(entry)}</p>
      </>
    ),
  },
  {
    heading: auditLog.columns.change,
    cell: (entry) => <p className={styles.text}>{describeChange(entry)}</p>,
  },
  {
    heading: auditLog.columns.reason,
    cell: ({ reason, evidenceRefs }) => (
      <>
        <p className={styles.text}>{reason}</p>
        {evidenceRefs && <p>{auditLog.references(evidenceRefs)}</p>}
      </>
    ),
  },
];

export function AuditLog({ issueId }: { issueId?: number }) {
  const [filter, setFilter] = useState<AuditFilter>(
    issueId === undefined ? {} : { issue: String(issueId) },
  );
  const [page, setPage] = useState(1);
  const [isExporting, setIsExporting] = useState(false);
  const load = useCallback(() => getAuditLog(filter, page), [filter, page]);
  const { data, error, reload } = useLoad(load);
  return (
    <>
      <Filters
        issueId={issueId}
        onApply={(chosen) => {
          setFilter(chosen);
          setPage(1);
        }}
      />
      {!data ? (
        <NotLoaded title={auditLog.failed} error={error} onRetry={reload} />
      ) : (
        <>
          <SectionTitle
            title={auditLog.entries(data.total)}
            actions={
              data.total > 0 && (
                <Button
                  label={auditLog.export.open}
                  kind="secondary"
                  onClick={() => setIsExporting(true)}
                />
              )
            }
          />
          {data.entries.length === 0 ? (
            <EmptyState title={auditLog.empty} message={auditLog.emptyNote} />
          ) : (
            <DataTable
              caption={auditLog.caption}
              columns={COLUMNS}
              rows={data.entries}
              rowKey={({ id }) => String(id)}
            />
          )}
          {data.total > data.pageSize && (
            <Pagination
              page={data.page}
              pageSize={data.pageSize}
              total={data.total}
              onChange={setPage}
            />
          )}
          {isExporting && (
            <ExportDialog
              filter={filter}
              total={data.total}
              onClose={() => setIsExporting(false)}
            />
          )}
        </>
      )}
    </>
  );
}
