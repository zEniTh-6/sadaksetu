"use client";

import { useCallback, useState } from "react";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Timeline } from "@/components/Timeline";
import { getEscalation, type Escalation } from "@/lib/escalations";
import { formatDateTime, formatDay } from "@/lib/format";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { NotLoaded } from "../../NotLoaded";
import { describeActor, describeChange } from "../../audit-log/describe";
import styles from "../../evidence/Evidence.module.css";
import { EscalationActions } from "./EscalationActions";
import { JobDetails } from "./JobDetails";

const { assign, auditLog, escalations } = messages;

export function EscalationReview({ id }: { id: number }) {
  const load = useCallback(() => getEscalation(id), [id]);
  const { data: job, error, reload, setData } = useLoad(load);
  const [done, setDone] = useState<string>();
  if (!job) {
    return (
      <NotLoaded title={escalations.failed} error={error} onRetry={reload} />
    );
  }
  return (
    <div className={styles.page}>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <JobDetails job={job} />
      <EscalationActions
        issue={job}
        onDone={(updated, text) => {
          setData(updated);
          setDone(text);
        }}
        onReload={() => {
          setDone(undefined);
          reload();
        }}
      />
      <div className={styles.columns}>
        <ClockEvents job={job} />
        <History job={job} />
      </div>
    </div>
  );
}

function ClockEvents({ job }: { job: Escalation }) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={escalations.clock} />
        <Timeline
          steps={job.clockEvents.map(({ type, at, deadline, reason }) => ({
            title: assign.events[type](formatDay(deadline)),
            time: formatDateTime(at),
            text: reason,
            icon: "schedule" as const,
          }))}
        />
      </div>
    </Card>
  );
}

function History({ job }: { job: Escalation }) {
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={escalations.history} />
        <Timeline
          steps={job.history.map((entry) => ({
            title: [auditLog.actions[entry.action], describeChange(entry)]
              .filter(Boolean)
              .join(": "),
            time: `${formatDateTime(entry.at)} · ${describeActor(entry)}`,
            text: entry.reason,
            icon: "history" as const,
          }))}
        />
      </div>
    </Card>
  );
}
