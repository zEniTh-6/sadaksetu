import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type { ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "../../evidence/Evidence.module.css";

const { rejections } = messages;

// Why a report that was rejected before is here again.
export function AddedLater({
  details,
}: {
  details: ReviewIssue["rejectionDetails"];
}) {
  return details.toReversed().map((detail) => (
    <Card key={detail.id}>
      <div className={styles.section}>
        <SectionTitle
          title={rejections.added}
          note={formatDateTime(detail.sentAt)}
        />
        <p className={styles.text}>{detail.details}</p>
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
          <p>{rejections.forAdmin}</p>
        )}
      </div>
    </Card>
  ));
}
