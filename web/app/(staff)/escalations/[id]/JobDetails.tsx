import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { StatusPill } from "@/components/StatusPill";
import type { Escalation } from "@/lib/escalations";
import { formatDateTime, formatDay, formatPlace } from "@/lib/format";
import { messages } from "@/messages";
import { clockText } from "../../assign/clockText";
import { LateArrival } from "../../LateArrival";
import { StartTimes } from "../../StartTimes";
import { Description } from "../../Description";
import styles from "../../evidence/Evidence.module.css";

const { assign, escalations, lists, report } = messages;

export function JobDetails({ job }: { job: Escalation }) {
  const { officer } = job;
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={escalations.job}
          actions={
            <StatusPill status={job.status} closure={job.closure?.type} />
          }
        />
        <div className={styles.columns}>
          <div className={styles.section}>
            <Detail label={report.description}>
              <Description issue={job} className={styles.text} />
            </Detail>
            <Detail label={report.location}>
              {formatPlace(job.latitude, job.longitude)}
            </Detail>
            <Detail label={assign.priority}>{job.priorityName}</Detail>
            {job.instructions && (
              <Detail label={escalations.instructions}>
                <p className={styles.text}>{job.instructions}</p>
              </Detail>
            )}
          </div>
          <div className={styles.section}>
            <Detail label={assign.deadline}>
              <p className={styles.strong}>{formatDay(job.deadline)}</p>
              {job.isOpen && <p>{clockText(job)}</p>}
              <LateArrival times={job.lateArrival} />
            </Detail>
            <Detail label={escalations.contractor}>
              {job.contractor.companyName}
            </Detail>
            <Detail label={escalations.officer}>
              <p>{officer.fullName}</p>
              {!officer.isActive && <p>{lists.needsOfficer}</p>}
            </Detail>
            <Detail label={escalations.assignedBy}>
              {escalations.assigned(
                formatDateTime(job.assignedAt),
                job.assignedBy,
              )}
            </Detail>
            <Detail label={assign.workStarted}>
              <StartTimes {...job} />
            </Detail>
            <Detail label={escalations.escalatedAt}>
              {job.escalatedAt
                ? formatDateTime(job.escalatedAt)
                : escalations.notYet}
            </Detail>
          </div>
        </div>
      </div>
    </Card>
  );
}
