import Link from "next/link";
import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import { formatAge } from "@/lib/format";
import type { PossibleDuplicate } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { report } = messages;

export function DuplicateList({ issues }: { issues: PossibleDuplicate[] }) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={report.duplicates} note={report.duplicatesNote} />
        {issues.length === 0 && (
          <p className={styles.muted}>{report.noDuplicates}</p>
        )}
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
  issue: PossibleDuplicate;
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
      </div>
    </>
  );
}
