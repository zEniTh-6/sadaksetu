import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import {
  recordRecurrenceCause,
  type Recurrence,
  type ReviewIssue,
} from "@/lib/issues";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import { CauseForm } from "../../CauseForm";
import styles from "./ReportReview.module.css";

const { earlierRepair, report, trackRecord } = messages;

interface Props extends ActionProps<ReviewIssue> {
  recurrence: Recurrence;
}

export function EarlierRepair({ recurrence, issue, ...actions }: Props) {
  const [isOpen, setOpen] = useState(false);
  const { issueId, reference, resolvedAt, contractor, cause } = recurrence;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={earlierRepair.title} note={earlierRepair.note} />
        <Detail label={earlierRepair.issue}>
          <Link href={`/review/${issueId}`} className={styles.link}>
            {reference}
          </Link>
          <p className={styles.muted}>
            {report.distanceAway(recurrence.distanceM)}
          </p>
        </Detail>
        <Detail label={earlierRepair.resolved}>
          {formatDateTime(resolvedAt)}
        </Detail>
        <Detail label={earlierRepair.contractor}>{contractor}</Detail>
        <Detail label={earlierRepair.repairs(recurrence.radiusM)}>
          {recurrence.repairCount}
          <p className={styles.muted}>{earlierRepair.repairsNote}</p>
        </Detail>
        <Detail label={trackRecord.cause}>
          {cause ? (
            <>
              <p className={styles.text}>
                {trackRecord.causeIs(
                  trackRecord.causes[cause.cause],
                  cause.reason,
                )}
              </p>
              <p className={styles.muted}>
                {cause.recordedBy}, {formatDateTime(cause.recordedAt)}
              </p>
            </>
          ) : (
            trackRecord.noCause
          )}
        </Detail>
        {!cause && issue.closure === null && (
          <div className={styles.buttons}>
            <Button
              label={trackRecord.add}
              kind="secondary"
              onClick={() => setOpen(true)}
            />
          </div>
        )}
      </div>
      {isOpen && (
        <CauseForm
          {...actions}
          title={trackRecord.add}
          onSave={(value, reason) =>
            recordRecurrenceCause(issue.id, value, reason)
          }
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}
