"use client";

import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { StatusPill } from "@/components/StatusPill";
import { formatDateTime, formatPlace } from "@/lib/format";
import { getRejection, type Rejection } from "@/lib/rejections";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { Description } from "../../Description";
import styles from "../../evidence/Evidence.module.css";
import { NotLoaded } from "../../NotLoaded";
import { Questions } from "../../Questions";
import { SiteChecks } from "../../SiteChecks";
import { RejectionForm, type RejectionAction } from "./RejectionForm";

const { rejections, report } = messages;

export function RejectionReview({ id }: { id: number }) {
  const load = useCallback(() => getRejection(id), [id]);
  const { data: issue, error, reload, setData } = useLoad(load);
  const [done, setDone] = useState<string>();
  const [open, setOpen] = useState<RejectionAction | null>(null);

  if (!issue) {
    return (
      <NotLoaded title={rejections.failed} error={error} onRetry={reload} />
    );
  }
  const { detail } = issue;
  return (
    <div className={styles.page}>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <div className={styles.columns}>
        <Card>
          <div className={styles.section}>
            <SectionTitle title={rejections.added} />
            <p className={styles.text}>{detail.details}</p>
            <p>{rejections.addedAt(formatDateTime(detail.sentAt))}</p>
            {detail.photo && (
              <IssueImage
                path={detail.photo.photoUrl}
                description={rejections.newPhoto}
                size="large"
              />
            )}
            {detail.decision ? (
              <Detail label={rejections.decisions[detail.decision]}>
                <p className={styles.text}>{detail.decisionReason}</p>
              </Detail>
            ) : (
              <div className={styles.section}>
                <Button
                  label={rejections.forms.undo.submit}
                  onClick={() => setOpen("undo")}
                />
                <Button
                  label={rejections.forms.keep.submit}
                  kind="secondary"
                  onClick={() => setOpen("keep")}
                />
              </div>
            )}
          </div>
        </Card>
        <FirstReport issue={issue} />
      </div>
      <Questions questions={issue.questions} />
      <SiteChecks checks={issue.siteChecks} />
      {open && (
        <RejectionForm
          action={open}
          issue={issue}
          onDone={(updated, text) => {
            setData(updated);
            setDone(text);
          }}
          onReload={() => {
            setDone(undefined);
            reload();
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

function FirstReport({ issue }: { issue: Rejection }) {
  const { closure, rejectedBy } = issue;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={rejections.report}
          actions={<StatusPill status={issue.status} closure={closure?.type} />}
        />
        <IssueImage
          path={issue.photoUrl}
          description={report.photoAlt(issue.reference)}
          size="large"
        />
        <Description issue={issue} className={styles.text} />
        <Detail label={report.location}>
          {formatPlace(issue.latitude, issue.longitude)}
        </Detail>
        {closure && rejectedBy && (
          <Detail
            label={rejections.rejectedBy(
              rejectedBy,
              formatDateTime(closure.closedAt),
            )}
          >
            <p className={styles.text}>{closure.reason}</p>
          </Detail>
        )}
      </div>
    </Card>
  );
}
