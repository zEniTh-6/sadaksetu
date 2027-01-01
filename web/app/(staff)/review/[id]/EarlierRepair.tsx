import Link from "next/link";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type { Recurrence } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { earlierRepair, report } = messages;

export function EarlierRepair({ recurrence }: { recurrence: Recurrence }) {
  const { issueId, reference, resolvedAt, contractor } = recurrence;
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
      </div>
    </Card>
  );
}
