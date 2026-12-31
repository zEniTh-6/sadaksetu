import { statusPills } from "@sadaksetu/tokens";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Timeline, type TimelineStep } from "@/components/Timeline";
import { formatDateTime } from "@/lib/format";
import type { ReviewIssue } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./ReportReview.module.css";

const { report } = messages;

export function History({ issue }: { issue: ReviewIssue }) {
  const steps: TimelineStep[] = issue.timeline.map((change) => ({
    title: statusPills[change.status].label,
    time: formatDateTime(change.changedAt),
    text: change.reason,
  }));
  if (issue.closure) {
    steps.push({
      title: messages.timeline.closed[issue.closure.type],
      time: formatDateTime(issue.closure.closedAt),
      text: issue.closure.reason,
      icon: "close",
    });
  }
  return (
    <>
      <Card>
        <div className={styles.section}>
          <SectionTitle title={report.history} />
          <Timeline steps={steps} />
        </div>
      </Card>
      {issue.infoRequests.length > 0 && (
        <Card>
          <div className={styles.section}>
            <SectionTitle title={report.questions} />
            <Timeline
              steps={issue.infoRequests.map((request) => ({
                title: request.question,
                time: formatDateTime(request.createdAt),
                text: request.answer
                  ? `${report.answer}: ${request.answer}`
                  : report.noAnswer,
                icon: "schedule",
              }))}
            />
          </div>
        </Card>
      )}
    </>
  );
}
