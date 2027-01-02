import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime, formatPlace, formatSupport } from "@/lib/format";
import { issueReference, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import { Description } from "../../Description";
import { DescriptionForm } from "./DescriptionForm";
import styles from "./ReportReview.module.css";

const { report, voice: texts } = messages;

function time(iso: string | null): string {
  return iso ? formatDateTime(iso) : report.notRecorded;
}

export function ReportDetails(actions: ActionProps<ReviewIssue>) {
  const { issue } = actions;
  const { photo, reporter, recording } = issue;
  const [isOpen, setOpen] = useState(false);
  const canCheck =
    recording && recording.textState !== "CITIZEN" && issue.closure === null;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={report.details} />
        <Detail label={report.description}>
          <Description issue={issue} className={styles.text} />
          {recording?.checkedBy && recording.checkedAt && (
            <p className={styles.muted}>
              {texts.checkedBy(
                recording.checkedBy,
                formatDateTime(recording.checkedAt),
              )}
            </p>
          )}
          {recording?.originalText &&
            recording.originalText !== issue.description && (
              <p className={`${styles.muted} ${styles.text}`}>
                {texts.original(recording.originalText)}
              </p>
            )}
        </Detail>
        {canCheck && (
          <div className={styles.buttons}>
            <Button
              label={texts.check}
              kind="secondary"
              onClick={() => setOpen(true)}
            />
          </div>
        )}
        <Detail label={report.reporter}>
          {reporter.fullName}, {reporter.phone}
        </Detail>
        <Detail label={report.location}>
          {formatPlace(issue.latitude, issue.longitude)}
        </Detail>
        <Detail label={report.support}>{formatSupport(issue)}</Detail>
        <Detail label={report.photoTaken}>{time(photo.capturedAt)}</Detail>
        <Detail label={report.deviceTime}>{time(photo.deviceTime)}</Detail>
        <Detail label={report.received}>{time(photo.receivedAt)}</Detail>
        {issue.duplicateOf !== null && (
          <Detail label={report.duplicateOf}>
            <ReportLink id={issue.duplicateOf} />
          </Detail>
        )}
        {issue.duplicates.length > 0 && (
          <Detail label={report.linkedReports}>
            {issue.duplicates.map((id) => (
              <p key={id}>
                <ReportLink id={id} />
              </p>
            ))}
          </Detail>
        )}
      </div>
      {isOpen && (
        <DescriptionForm {...actions} onClose={() => setOpen(false)} />
      )}
    </Card>
  );
}

function ReportLink({ id }: { id: number }) {
  return (
    <Link href={`/review/${id}`} className={styles.link}>
      {issueReference(id)}
    </Link>
  );
}
