import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type { ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { photoCheck, report } = messages;

export function PhotoCheck({ issue }: { issue: ReviewIssue }) {
  const { aiCheck } = issue;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={photoCheck.title} note={photoCheck.note} />
        {aiCheck.state === "PENDING" && (
          <p className={styles.muted}>{photoCheck.pending}</p>
        )}
        {aiCheck.state === "FAILED" && (
          <Message
            kind="info"
            title={photoCheck.failed}
            message={photoCheck.failedNote}
          />
        )}
        {aiCheck.state === "DONE" && (
          <>
            <p>{photoCheck.reasons[aiCheck.reason]}</p>
            {aiCheck.risk && (
              <Detail label={photoCheck.risk}>
                {photoCheck.levels[aiCheck.risk.level]}
                <p className={styles.muted}>
                  {photoCheck.factors(aiCheck.risk)}
                </p>
              </Detail>
            )}
            {aiCheck.confirmedAt && (
              <Message
                kind="info"
                icon="person"
                title={photoCheck.confirmed}
                message={formatDateTime(aiCheck.confirmedAt)}
              />
            )}
            <p className={styles.muted}>
              {aiCheck.model.name} {aiCheck.model.version}
              {aiCheck.reason !== "UNSURE" &&
                photoCheck.confidence(aiCheck.confidence)}
            </p>
          </>
        )}
        {issue.earlierPhotos.map((photo) => (
          <Detail key={photo.id} label={photoCheck.earlierPhoto}>
            <IssueImage
              path={photo.photoUrl}
              description={photoCheck.earlierPhotoAlt(issue.reference)}
              size="large"
            />
            <p className={styles.muted}>
              {report.received} {formatDateTime(photo.receivedAt)}
            </p>
          </Detail>
        ))}
      </div>
    </Card>
  );
}
