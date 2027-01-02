import Link from "next/link";
import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import { formatAge } from "@/lib/format";
import type { NearbyReport } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { report } = messages;

interface Props {
  title: string;
  note: string;
  empty?: string;
  issues: NearbyReport[];
}

export function DuplicateList({ title, note, empty, issues }: Props) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={title} note={note} />
        {issues.length === 0 && <p className={styles.muted}>{empty}</p>}
        {issues.map((issue) => (
          <div key={issue.id} className={styles.duplicate}>
            <DuplicateSummary issue={issue}>
              <Link href={`/review/${issue.id}`} className={styles.link}>
                {issue.reference}
              </Link>
            </DuplicateSummary>
            <StatusPill status={issue.status} />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function DuplicateSummary({
  issue,
  children,
}: {
  issue: NearbyReport;
  children: React.ReactNode;
}) {
  return (
    <>
      <IssueImage
        path={issue.thumbnailUrl}
        description={report.photoAlt(issue.reference)}
        size="thumbnail"
      />
      <div>
        {children}
        <p>
          {report.distanceAway(issue.distanceM)},{" "}
          {report.reported(formatAge(issue.createdAt)).toLowerCase()}
        </p>
        <p className={`${styles.muted} ${styles.text}`}>{issue.description}</p>
        <p className={styles.muted}>{compare(issue)}</p>
      </div>
    </>
  );
}

function compare({ textSimilarity, isPhotoSimilar }: NearbyReport): string {
  return [
    isPhotoSimilar && report.similarPhoto,
    textSimilarity === null
      ? report.textNotCompared
      : report.textSimilarity(textSimilarity),
  ]
    .filter(Boolean)
    .join(". ");
}
