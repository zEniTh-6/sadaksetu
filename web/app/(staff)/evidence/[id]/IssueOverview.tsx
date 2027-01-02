import Link from "next/link";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { StatusPill } from "@/components/StatusPill";
import { formatDateTime, formatDay, formatPlace } from "@/lib/format";
import type { RepairDetails } from "@/lib/repairs";
import { messages } from "@/messages";
import { clockText } from "../../assign/clockText";
import { Description } from "../../Description";
import styles from "../Evidence.module.css";
import { FlagList } from "./FlagList";

const { assign, evidence, report } = messages;

interface Props {
  issue: RepairDetails;
  role: "OFFICER" | "ADMIN";
}

export function IssueOverview({ issue, role }: Props) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={report.details}
          actions={<StatusPill status={issue.status} />}
        />
        <div className={styles.columns}>
          <div className={styles.section}>
            <Detail label={report.description}>
              <Description issue={issue} className={styles.text} />
            </Detail>
            <Detail label={report.location}>
              {formatPlace(issue.latitude, issue.longitude)}
            </Detail>
            {role === "OFFICER" && (
              <Link href={`/review/${issue.id}`} className={styles.strong}>
                {messages.prioritise.openReport}
              </Link>
            )}
          </div>
          <div className={styles.section}>
            <Detail label={assign.priority}>
              <span className={styles.strong}>{issue.priorityName}</span>
            </Detail>
            <Detail label={assign.deadline}>
              <p className={styles.strong}>{formatDay(issue.deadline)}</p>
              {issue.status === "IN_PROGRESS" && <p>{clockText(issue)}</p>}
            </Detail>
            {issue.waiting && (
              <Detail label={evidence.waitingLabel}>
                {evidence.waitingFor[issue.waiting.waitingFor](
                  formatDateTime(issue.waiting.waitingSince),
                )}
              </Detail>
            )}
            {issue.flags.length > 0 && (
              <Detail label={evidence.flags}>
                <FlagList flags={issue.flags} />
              </Detail>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
