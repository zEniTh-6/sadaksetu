import Link from "next/link";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime, formatPlace, formatSupport } from "@/lib/format";
import { issueReference, type ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { report } = messages;

function time(iso: string | null): string {
  return iso ? formatDateTime(iso) : report.notRecorded;
}

export function ReportDetails({ issue }: { issue: ReviewIssue }) {
  const { photo, reporter } = issue;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={report.details} />
        <Detail label={report.description}>
          <p className={styles.text}>{issue.description}</p>
        </Detail>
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
