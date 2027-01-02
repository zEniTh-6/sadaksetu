import Link from "next/link";
import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { StatusPill } from "@/components/StatusPill";
import type { AssignIssue } from "@/lib/assignments";
import { formatDateTime, formatPlace } from "@/lib/format";
import type { PriorityNames } from "@/lib/priorities";
import { messages } from "@/messages";
import { Description } from "../../Description";
import styles from "../Assign.module.css";

const { assign, report } = messages;

export function ReportSummary({
  issue,
  names,
}: {
  issue: AssignIssue;
  names: PriorityNames;
}) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={report.details}
          actions={<StatusPill status={issue.status} />}
        />
        <IssueImage
          path={issue.photoUrl}
          description={report.photoAlt(issue.reference)}
          size="large"
        />
        <Detail label={report.description}>
          <Description issue={issue} className={styles.text} />
        </Detail>
        <Detail label={assign.priority}>
          <span className={styles.strong}>
            {issue.priority && names[issue.priority]}
          </span>
        </Detail>
        <Detail label={assign.reported}>
          {formatDateTime(issue.createdAt)}
        </Detail>
        <Detail label={report.location}>
          {formatPlace(issue.latitude, issue.longitude)}
        </Detail>
        <Detail label={report.support}>
          {messages.queue.supporters(issue.supportCount)}
        </Detail>
        <Link href={`/review/${issue.id}`} className={styles.strong}>
          {messages.prioritise.openReport}
        </Link>
      </div>
    </Card>
  );
}
