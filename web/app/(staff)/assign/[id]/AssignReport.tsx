"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { getAssignData, type AssignIssue } from "@/lib/assignments";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "../Assign.module.css";
import { AssignForm } from "./AssignForm";
import { CurrentJob } from "./CurrentJob";
import { EarlierJobs } from "./EarlierJobs";
import { ReportSummary } from "./ReportSummary";

const { assign } = messages;

export function AssignReport({ id }: { id: number }) {
  const router = useRouter();
  const load = useCallback(() => getAssignData(id), [id]);
  const { data, error, reload, setData } = useLoad(load);
  const [done, setDone] = useState<string>();

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={messages.report.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const { issue, priorityNames, contractors } = data;
  if (!issue.defaultDeadline) {
    return (
      <EmptyState
        title={assign.noPriority}
        message={assign.noPriorityNote}
        actionLabel={messages.prioritise.title}
        onAction={() => router.push("/prioritise")}
      />
    );
  }

  const actions = {
    issue,
    onDone: (updated: AssignIssue, text: string) => {
      setData({ ...data, issue: updated });
      setDone(text);
    },
    onReload: () => {
      setDone(undefined);
      reload();
    },
  };
  return (
    <div className={styles.columns}>
      <div className={styles.column}>
        {done && <Message kind="info" icon="checkCircle" title={done} />}
        {issue.job && <CurrentJob {...actions} job={issue.job} />}
        <AssignForm
          key={issue.job?.id}
          issue={issue}
          defaultDeadline={issue.defaultDeadline}
          contractors={contractors}
          onDone={(text) => {
            setDone(text);
            // Also loads the new numbers of open jobs.
            reload();
          }}
          onReload={actions.onReload}
        />
      </div>
      <div className={styles.column}>
        <ReportSummary issue={issue} names={priorityNames} />
        <EarlierJobs jobs={issue.earlierJobs} />
      </div>
    </div>
  );
}
