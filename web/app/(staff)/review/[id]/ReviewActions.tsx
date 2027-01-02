import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import { formatAge } from "@/lib/format";
import { acceptIssue, type ReviewIssue } from "@/lib/issues";
import { useAction } from "@/lib/useAction";
import { messages } from "@/messages";
import { ActionFailed } from "../../ActionFailed";
import type { ActionProps } from "../../ActionDialog";
import { DuplicateForm } from "./DuplicateForm";
import { InfoForm } from "./InfoForm";
import { RejectForm } from "./RejectForm";
import styles from "./ReportReview.module.css";

const { actions, report } = messages;

const FORMS = {
  reject: RejectForm,
  duplicate: DuplicateForm,
  requestInfo: InfoForm,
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
        <div className={styles.buttons}>
          {isNew && (
            <Button
              label={actions.accept}
              icon="checkCircle"
              loading={busy}
              onClick={() =>
                void run(async () =>
                  onDone(await acceptIssue(issue.id), actions.done.accept),
                )
              }
            />
          )}
          {isNew && (
            <Button
              label={actions.requestInfo}
              kind="secondary"
              disabled={busy}
              onClick={() => setOpen("requestInfo")}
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
