"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { Pagination } from "@/components/Pagination";
import { SectionTitle } from "@/components/SectionTitle";
import { getPublicPhotos, type PublicPhoto } from "@/lib/publication";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { NotLoaded } from "../NotLoaded";
import { UnpublishForm } from "../PhotoPublishing";
import { RefreshButton } from "../RefreshButton";
import styles from "./PublicPhotoList.module.css";

const { publishing, evidence } = messages;
const texts = publishing.publicPhotos;

const KINDS: Record<PublicPhoto["kind"], string> = {
  REPORT: evidence.photos.report,
  REPAIR: evidence.photos.contractor,
  INSPECTION: evidence.photos.officer,
};

export function PublicPhotoList() {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PublicPhoto>();
  const [done, setDone] = useState<string>();
  const load = useCallback(() => getPublicPhotos(page), [page]);
  const { data, error, reload, refresh } = useLoad(load);

  if (!data || error) {
    return <NotLoaded title={texts.failed} error={error} onRetry={reload} />;
  }

  const columns: Column<PublicPhoto>[] = [
    {
      heading: texts.columns.report,
      cell: ({ issueId, kind, thumbnailUrl, reference }) => (
        <Link
          href={
            kind === "REPORT" ? `/review/${issueId}` : `/evidence/${issueId}`
          }
          className={styles.report}
        >
          <IssueImage path={thumbnailUrl} description="" size="thumbnail" />
          {reference}
        </Link>
      ),
    },
    {
      heading: texts.columns.description,
      cell: ({ description }) => (
        <span className={styles.description}>{description}</span>
      ),
    },
    { heading: texts.columns.photo, cell: ({ kind }) => KINDS[kind] },
    {
      heading: texts.columns.action,
      cell: (photo) => (
        <Button
          label={publishing.undo.open}
          aria-label={`${publishing.undo.open}, ${photo.reference}, ${KINDS[photo.kind]}`}
          icon="visibilityOff"
          kind="secondary"
          onClick={() => setSelected(photo)}
        />
      ),
    },
  ];
  return (
    <>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <SectionTitle
        title={texts.total(data.total)}
        actions={<RefreshButton onClick={reload} />}
      />
      {data.photos.length === 0 ? (
        <EmptyState title={texts.empty} message={texts.emptyNote} />
      ) : (
        <DataTable
          caption={texts.caption}
          columns={columns}
          rows={data.photos}
          rowKey={({ id }) => String(id)}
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
      {selected && (
        <UnpublishForm
          issueId={selected.issueId}
          photoId={selected.id}
          onDone={(message) => {
            setDone(message);
            // The last photo of a page leaves that page empty.
            if (data.photos.length === 1 && page > 1) {
              setPage(page - 1);
            } else {
              refresh();
            }
          }}
          onClose={() => setSelected(undefined)}
        />
      )}
    </>
  );
}
