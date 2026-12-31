import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Timeline } from "@/components/Timeline";
import type { EarlierJob } from "@/lib/assignments";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/messages";
import styles from "../Assign.module.css";

const { assign } = messages;

export function EarlierJobs({ jobs }: { jobs: EarlierJob[] }) {
  if (jobs.length === 0) {
    return null;
  }
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={assign.earlierJobs} />
        <Timeline
          steps={jobs.map((job) => ({
            title: job.contractor.companyName,
            time: assign.period(
              formatDateTime(job.assignedAt),
              formatDateTime(job.endedAt),
            ),
            text: job.startedAt
              ? `${job.endReason} (${assign.startedOn(formatDateTime(job.startedAt))})`
              : job.endReason,
            icon: "close",
          }))}
        />
      </div>
    </Card>
  );
}
