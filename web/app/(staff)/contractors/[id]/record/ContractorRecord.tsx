import Link from "next/link";
import { useCallback, useState } from "react";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { DataTable } from "@/components/DataTable";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { formatDateTime, formatDay } from "@/lib/format";
import {
  correctCause,
  getTrackRecord,
  type ApprovedJob,
  type RepairReturn,
} from "@/lib/trackRecord";
import { useLoad } from "@/lib/useLoad";
import type { User } from "@/lib/user";
import { messages } from "@/messages";
import { CauseForm } from "../../../CauseForm";
import styles from "../../../evidence/Evidence.module.css";
import { NotLoaded } from "../../../NotLoaded";
import { RecordFigures } from "../../../RecordFigures";

const { trackRecord: texts } = messages;
const { columns } = texts;

interface Props {
  id: number;
  role: User["role"];
}

export function ContractorRecord({ id, role }: Props) {
  const load = useCallback(() => getTrackRecord(id, role), [id, role]);
  const { data: record, error, reload, refresh } = useLoad(load);
  const [correcting, setCorrecting] = useState<RepairReturn>();
  const [done, setDone] = useState<string>();
  if (!record) {
    return <NotLoaded title={texts.failed} error={error} onRetry={reload} />;
  }

  const isAdmin = role === "ADMIN";
  // The Admin reads a report through its history.
  const path = isAdmin ? "/audit-log?issue=" : "/review/";
  const issue = ({
    issueId,
    reference,
  }: {
    issueId: number;
    reference: string;
  }) => (
    <Link href={`${path}${issueId}`} className={styles.strong}>
      {reference}
    </Link>
  );
  const repairs = (jobs: ApprovedJob[]) => (
    <DataTable
      caption={texts.approved}
      rows={jobs}
      rowKey={({ issueId, approvedAt }) => `${issueId}-${approvedAt}`}
      columns={[
        { heading: columns.report, cell: issue },
        {
          heading: columns.approved,
          cell: ({ approvedAt }) => formatDateTime(approvedAt),
        },
        { heading: columns.deadline, cell: (job) => <Deadline job={job} /> },
        { heading: columns.sentBack, cell: (job) => <Rejections job={job} /> },
        {
          heading: columns.after,
          cell: (job) => (
            <div className={styles.section}>
              <span>{texts.outcomes[job.outcome]}</span>
              {job.returns.map((entry) => (
                <ReturnEntry
                  key={`${entry.type}-${entry.aboutId}`}
                  entry={entry}
                  onCorrect={isAdmin ? () => setCorrecting(entry) : undefined}
                />
              ))}
            </div>
          ),
        },
      ]}
    />
  );

  return (
    <div className={styles.page}>
      {done && <Message kind="info" icon="checkCircle" title={done} />}
      <Card>
        <div className={styles.section}>
          <SectionTitle
            title={record.contractor.companyName}
            note={texts.period(record.months, record.recurrenceDays)}
          />
          <RecordFigures figures={record.figures} />
          <p>{texts.fewCases(record.minCases)}</p>
        </div>
      </Card>
      <SectionTitle title={texts.approved} />
      {record.approved.length > 0 ? (
        repairs(record.approved)
      ) : (
        <p>{texts.noApproved}</p>
      )}
      {record.open.length > 0 && (
        <>
          <SectionTitle title={texts.open} />
          <DataTable
            caption={texts.open}
            rows={record.open}
            rowKey={({ issueId }) => String(issueId)}
            columns={[
              { heading: columns.report, cell: issue },
              {
                heading: columns.deadline,
                cell: ({ deadline, isOverdue }) =>
                  isOverdue
                    ? texts.overdueSince(formatDay(deadline))
                    : formatDay(deadline),
              },
            ]}
          />
        </>
      )}
      {record.takenAwayLate.length > 0 && (
        <>
          <SectionTitle title={texts.lost} note={texts.lostNote} />
          <DataTable
            caption={texts.lost}
            rows={record.takenAwayLate}
            rowKey={({ issueId, endedAt }) => `${issueId}-${endedAt}`}
            columns={[
              { heading: columns.report, cell: issue },
              {
                heading: columns.deadline,
                cell: ({ deadline }) => formatDay(deadline),
              },
              {
                heading: columns.takenAway,
                cell: ({ endedAt }) => formatDateTime(endedAt),
              },
              { heading: columns.reason, cell: ({ reason }) => reason },
            ]}
          />
        </>
      )}
      {correcting && (
        <CauseForm<unknown>
          title={texts.correctTitle}
          onSave={(cause, reason) => correctCause(correcting, cause, reason)}
          onDone={(_result, message) => {
            setDone(message);
            refresh();
          }}
          onClose={() => setCorrecting(undefined)}
        />
      )}
    </div>
  );
}

function Deadline({ job }: { job: ApprovedJob }) {
  return (
    <>
      <p>{formatDay(job.deadline)}</p>
      <p>{job.isOnTime ? texts.wasOnTime : texts.wasLate}</p>
      {job.isExtended && <p>{texts.wasExtended}</p>}
    </>
  );
}

function Rejections({ job }: { job: ApprovedJob }) {
  return job.rejections.length === 0 ? (
    texts.never
  ) : (
    <div className={styles.section}>
      {job.rejections.map(({ at, isPartlyRepaired, reason }) => (
        <p key={at} className={styles.text}>
          {isPartlyRepaired ? texts.partly : texts.notRepaired}: {reason}
        </p>
      ))}
    </div>
  );
}

function ReturnEntry({
  entry,
  onCorrect,
}: {
  entry: RepairReturn;
  onCorrect?: () => void;
}) {
  const { type, newReference, at, cause, reason } = entry;
  return (
    <div>
      <p>
        {type === "DISPUTE"
          ? texts.reopened(formatDateTime(at))
          : texts.reportedAgain(newReference!, formatDateTime(at))}
      </p>
      <p className={styles.text}>
        {cause ? texts.causeIs(texts.causes[cause], reason!) : texts.noCause}
      </p>
      {onCorrect && (
        <Button
          label={cause ? texts.correct : texts.add}
          kind="secondary"
          onClick={onCorrect}
        />
      )}
    </div>
  );
}
