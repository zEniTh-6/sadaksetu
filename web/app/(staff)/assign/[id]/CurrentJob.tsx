import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { Timeline } from "@/components/Timeline";
import {
  pauseDeadline,
  resumeDeadline,
  type AssignIssue,
  type Job,
} from "@/lib/assignments";
import { formatDateTime, formatDay } from "@/lib/format";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import { StartTimes } from "../../StartTimes";
import styles from "../Assign.module.css";
import { clockText } from "../clockText";
import { ClockForm } from "./ClockForm";
import { DeadlineForm } from "./DeadlineForm";
import { RestrictedNote } from "./RestrictedNote";

const { assign } = messages;

interface Props extends ActionProps<AssignIssue> {
  job: Job;
}

export function CurrentJob({ job, ...actions }: Props) {
  const [open, setOpen] = useState<"move" | "pause" | "resume" | null>(null);
  const form = { ...actions, onClose: () => setOpen(null) };
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={assign.currentJob} />
        <Detail label={assign.contractor}>
          <p className={styles.strong}>{job.contractor.companyName}</p>
          {job.contractor.contactPhone && <p>{job.contractor.contactPhone}</p>}
        </Detail>
        <Detail label={assign.assigned}>
          {formatDateTime(job.assignedAt)}
        </Detail>
        <Detail label={assign.workStarted}>
          <StartTimes {...job} />
        </Detail>
        {job.instructions && (
          <Detail label={assign.instructions}>
            <p className={styles.text}>{job.instructions}</p>
          </Detail>
        )}
        <Detail label={assign.deadline}>
          <p className={styles.strong}>{formatDay(job.deadline)}</p>
          <p>{clockText(job)}</p>
        </Detail>
        {job.submissions.length > 0 && (
          <Link
            href={`/evidence/${actions.issue.id}`}
            className={styles.strong}
          >
            {messages.evidence.open}
          </Link>
        )}
        <RestrictedNote issue={actions.issue} deadline={job.deadline} />
        {job.suggestedDeadline && (
          <Message
            kind="info"
            title={assign.newDefault(formatDay(job.suggestedDeadline))}
            message={assign.newDefaultNote}
          />
        )}
        <div className={styles.buttons}>
          {job.isPaused ? (
            <Button
              label={assign.resume.submit}
              kind="secondary"
              onClick={() => setOpen("resume")}
            />
          ) : (
            <>
              <Button
                label={assign.move.submit}
                kind="secondary"
                onClick={() => setOpen("move")}
              />
              <Button
                label={assign.pause.submit}
                kind="secondary"
                onClick={() => setOpen("pause")}
              />
            </>
          )}
        </div>
        <Timeline
          steps={job.events.map((event) => ({
            title: assign.events[event.type](formatDay(event.deadline)),
            time: formatDateTime(event.at),
            text: event.reason,
            icon: event.type === "PAUSED" ? "schedule" : "check",
          }))}
        />
      </div>
      {open === "move" && <DeadlineForm {...form} job={job} />}
      {open === "pause" && (
        <ClockForm {...form} texts={assign.pause} save={pauseDeadline} />
      )}
      {open === "resume" && (
        <ClockForm {...form} texts={assign.resume} save={resumeDeadline} />
      )}
    </Card>
  );
}
