"use client";

import { useCallback, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { getRepairs, type RepairDetails } from "@/lib/repairs";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import styles from "../Evidence.module.css";
import { Attempt } from "./Attempt";
import { IssueOverview } from "./IssueOverview";

const { evidence } = messages;

interface Props {
  id: number;
  role: "OFFICER" | "ADMIN";
}

export function RepairEvidence({ id, role }: Props) {
  const load = useCallback(() => getRepairs(id, role), [id, role]);
  const { data: issue, error, reload, refresh, setData } = useLoad(load);
  const [done, setDone] = useState<string>();

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={evidence.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!issue) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const actions = {
    issue,
    onDone: (updated: RepairDetails, text: string) => {
      setData(updated);
      setDone(text);
    },
    onReload: () => {
      setDone(undefined);
      reload();
    },
  };
  const showPublished = (text: string) => {
    setDone(text);
    refresh();
  };
  return (
    <div className={styles.page}>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <IssueOverview issue={issue} role={role} />
      {issue.submissions
        .map((submission, index) => (
          <Attempt
            key={submission.id}
            {...actions}
            role={role}
            onPublished={role === "OFFICER" ? showPublished : undefined}
            submission={submission}
            position={index + 1}
          />
        ))
        .reverse()}
    </div>
  );
}
