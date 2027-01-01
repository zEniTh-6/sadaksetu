"use client";

import { useCallback, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Message } from "@/components/Message";
import { getDispute, type DisputeDetails } from "@/lib/disputes";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { Attempt } from "../../evidence/[id]/Attempt";
import { IssueOverview } from "../../evidence/[id]/IssueOverview";
import styles from "../../evidence/Evidence.module.css";
import { CitizenAnswers } from "./CitizenAnswers";
import { DisputeDecision } from "./DisputeDecision";
import { DisputeHistory } from "./DisputeHistory";

const { disputes } = messages;

export function DisputeReview({ id }: { id: number }) {
  const load = useCallback(() => getDispute(id), [id]);
  const { data: issue, error, reload, setData } = useLoad(load);
  const [done, setDone] = useState<string>();

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={disputes.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!issue) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }

  const onReload = () => {
    setDone(undefined);
    reload();
  };
  const { dispute } = issue;
  return (
    <div className={styles.page}>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      {dispute.isOwnApproval && dispute.waiting && (
        <Message
          title={disputes.ownApproval}
          message={disputes.ownApprovalNote}
        />
      )}
      <IssueOverview issue={issue} role="ADMIN" />
      <CitizenAnswers dispute={dispute} />
      <DisputeDecision
        issue={issue}
        onDone={(updated: DisputeDetails, text) => {
          setData(updated);
          setDone(text);
        }}
        onReload={onReload}
      />
      <DisputeHistory entries={dispute.decisions} />
      {issue.submissions
        .map((submission, index) => ({ submission, position: index + 1 }))
        // A new repair is decided on its own page.
        .filter(({ submission }) => submission.state !== "SUBMITTED")
        .reverse()
        .map(({ submission, position }) => (
          <Attempt
            key={submission.id}
            issue={issue}
            submission={submission}
            position={position}
            role="ADMIN"
            onDone={onReload}
            onReload={onReload}
          />
        ))}
    </div>
  );
}
