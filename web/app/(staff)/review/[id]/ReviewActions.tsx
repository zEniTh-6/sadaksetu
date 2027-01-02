import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import { formatAge } from "@/lib/format";
import { acceptIssue, type ReviewIssue } from "@/lib/issues";
import { resultOf } from "@/lib/siteChecks";
import { useAction } from "@/lib/useAction";
import { messages } from "@/messages";
import { ActionFailed } from "../../ActionFailed";
import type { ActionProps } from "../../ActionDialog";
import { DuplicateForm } from "./DuplicateForm";
import { InfoForm } from "./InfoForm";
import { RejectForm } from "./RejectForm";
import styles from "./ReportReview.module.css";
import { SiteCheckForm } from "./SiteCheckForm";

const { actions, report, siteChecks } = messages;

const FORMS = {
  reject: RejectForm,
  duplicate: DuplicateForm,
  requestInfo: InfoForm,
  siteCheck: SiteCheckForm,
};

export function ReviewActions({
  issue,
  onDone,
  onReload,
}: ActionProps<ReviewIssue>) {
  const [open, setOpen] = useState<keyof typeof FORMS | null>(null);
  const { busy, error, run } = useAction();
  const isNew = !issue.closure && issue.status === "REPORTED";
  const canClose =
    !issue.closure && ["REPORTED", "ACKNOWLEDGED"].includes(issue.status);
  const hasNearby =
    issue.possibleDuplicates.length + issue.otherNearby.length > 0;
  const Form = open && FORMS[open];
  const lastCheck = issue.siteChecks.at(-1);
  const isCheckOpen = lastCheck?.state === "OPEN";
  // Asking the citizen comes first then, and rejecting is still possible.
  const isNotFound = isNew && resultOf(lastCheck)?.finding === "NOT_FOUND";

  const askButton = isNew && (
    <Button
      label={actions.requestInfo}
      kind={isNotFound ? "primary" : "secondary"}
      disabled={busy}
      onClick={() => setOpen("requestInfo")}
    />
  );

  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={report.review}
          note={report.reported(formatAge(issue.createdAt))}
          actions={
            <StatusPill status={issue.status} closure={issue.closure?.type} />
          }
        />
        {!canClose && (
          <p className={styles.muted}>
            {issue.closure ? report.closed : report.nothingToDo}
          </p>
        )}
        {issue.status === "RESOLVED" && (
          <Link href={`/evidence/${issue.id}`}>{messages.evidence.open}</Link>
        )}
        {isNew && isCheckOpen && (
          <Message
            kind="info"
            icon="pinDrop"
            title={siteChecks.states.OPEN}
            message={siteChecks.canDecide}
          />
        )}
        {isNotFound && (
          <Message
            kind="info"
            icon="pinDrop"
            title={siteChecks.findings.NOT_FOUND}
            message={siteChecks.askFirst}
          />
        )}
        <div className={styles.buttons}>
          {isNotFound && askButton}
          {isNew && (
            <Button
              label={actions.accept}
              kind={isNotFound ? "secondary" : "primary"}
              icon="checkCircle"
              loading={busy}
              onClick={() =>
                void run(async () =>
                  onDone(await acceptIssue(issue.id), actions.done.accept),
                )
              }
            />
          )}
          {!isNotFound && askButton}
          {isNew && !isCheckOpen && (
            <Button
              label={actions.siteCheck}
              kind="secondary"
              disabled={busy}
              onClick={() => setOpen("siteCheck")}
            />
          )}
          {canClose && (
            <>
              <Button
                label={actions.duplicate}
                kind="secondary"
                disabled={busy || !hasNearby}
                onClick={() => setOpen("duplicate")}
              />
              <Button
                label={actions.reject}
                kind="danger"
                disabled={busy}
                onClick={() => setOpen("reject")}
              />
            </>
          )}
        </div>
        {canClose && !hasNearby && (
          <p className={styles.muted}>{report.noneNearby}</p>
        )}
        {error && <ActionFailed error={error} onReload={onReload} />}
      </div>
      {Form && (
        <Form
          issue={issue}
          onDone={onDone}
          onReload={onReload}
          onClose={() => setOpen(null)}
        />
      )}
    </Card>
  );
}
