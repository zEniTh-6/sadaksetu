import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type {
  OpenSubmission,
  RepairDetails,
  Submission,
  Visit,
} from "@/lib/repairs";
import { messages } from "@/messages";
import type { ActionProps } from "../../ActionDialog";
import styles from "../Evidence.module.css";
import { Decision } from "../../repairs/[id]/Decision";
import { EvidencePhotos } from "./EvidencePhotos";
import { LateArrival } from "../../LateArrival";
import { FlagList } from "./FlagList";

const { evidence } = messages;

interface Props extends ActionProps<RepairDetails> {
  submission: Submission;
  position: number;
  role: "OFFICER" | "ADMIN";
  // Only for an Officer, who marks the photos.
  onPublished?: (message: string) => void;
}

// One submitted repair with everything that is known about it.
export function Attempt({
  submission,
  position,
  role,
  onPublished,
  ...actions
}: Props) {
  const { isHidden } = submission;
  const publishing = onPublished && {
    issueId: actions.issue.id,
    onDone: onPublished,
  };
  return (
    <section className={styles.section} aria-label={evidence.attempt(position)}>
      <SectionTitle
        title={evidence.attempt(position)}
        note={`${evidence.submitted(formatDateTime(submission.receivedAt))} · ${stateText(submission)}`}
      />
      <div className={styles.photos}>
        <EvidencePhotos
          publishing={publishing}
          title={evidence.photos.report}
          photos={[actions.issue.reportPhoto]}
        />
        <EvidencePhotos
          publishing={publishing}
          title={evidence.photos.contractor}
          photos={isHidden ? [] : submission.photos}
          missing={
            <Message
              kind="info"
              icon="visibilityOff"
              title={evidence.hidden}
              message={evidence.hiddenNote}
            />
          }
        />
        <EvidencePhotos
          publishing={publishing}
          title={evidence.photos.officer}
          // The latest visit first.
          photos={
            isHidden
              ? []
              : submission.visits.toReversed().flatMap(({ photos }) => photos)
          }
          missing={
            <Message kind="info" icon="image" title={evidence.noSitePhoto} />
          }
        />
      </div>
      {!isHidden && <Facts submission={submission} />}
      {submission.state !== "SUBMITTED" ? (
        !isHidden && <PastDecision submission={submission} />
      ) : role === "ADMIN" && !isHidden ? (
        <Decision {...actions} submission={submission} />
      ) : (
        <NextStep issue={actions.issue} />
      )}
    </section>
  );
}

function stateText(submission: Submission): string {
  return !submission.isHidden &&
    submission.state === "REJECTED" &&
    submission.decidedFinding === "PARTLY_REPAIRED"
    ? evidence.sentBack
    : evidence.states[submission.state];
}

// What an Officer can do, or is waiting for.
function NextStep({ issue }: { issue: RepairDetails }) {
  if (issue.waiting?.waitingFor === "DECISION") {
    return (
      <Message kind="info" icon="schedule" title={evidence.waitsForAdmin} />
    );
  }
  if (!issue.mayVerify) {
    return (
      <Message
        kind="info"
        icon="group"
        title={evidence.otherOfficer}
        message={evidence.otherOfficerNote}
      />
    );
  }
  const reason = issue.waiting?.revisitReason;
  return reason ? (
    <Message
      kind="info"
      icon="pinDrop"
      title={evidence.revisit}
      message={evidence.revisitNote(reason)}
    />
  ) : (
    <Message
      kind="info"
      icon="pinDrop"
      title={evidence.waitsForVisit}
      message={evidence.hiddenNote}
    />
  );
}

function Facts({ submission }: { submission: OpenSubmission }) {
  return (
    <div className={styles.columns}>
      <Card>
        <div className={styles.section}>
          <Detail label={evidence.contractor}>
            <span className={styles.strong}>{submission.contractor}</span>
          </Detail>
          {submission.lateArrival && (
            <Detail label={evidence.arrivedLate}>
              <LateArrival times={submission.lateArrival} />
            </Detail>
          )}
          {submission.note && (
            <Detail label={evidence.contractorNote}>
              <p className={styles.text}>{submission.note}</p>
            </Detail>
          )}
          <Detail label={evidence.flags}>
            <FlagList flags={submission.flags} />
          </Detail>
        </div>
      </Card>
      <Card>
        <div className={styles.section}>
          <SectionTitle title={evidence.findings} />
          {submission.visits.map((visit) => (
            <VisitFacts key={visit.id} visit={visit} />
          ))}
          {submission.visits.length === 0 && <p>{evidence.noSitePhoto}</p>}
        </div>
      </Card>
    </div>
  );
}

export function VisitFacts({ visit }: { visit: Visit }) {
  const { finding, flags } = visit;
  return (
    <Detail
      label={evidence.findingBy(
        visit.officer,
        formatDateTime(visit.finishedAt ?? visit.startedAt),
      )}
    >
      <p className={styles.strong}>
        {finding ? evidence.findingNames[finding] : evidence.findingMissing}
      </p>
      {visit.notes && <p className={styles.text}>{visit.notes}</p>}
      {visit.differenceReason && (
        <p className={styles.text}>
          {evidence.differs(visit.differenceReason)}
        </p>
      )}
      {visit.isFarAway && <p>{evidence.farAway}</p>}
      {visit.isLocationMissing && <p>{evidence.noLocation}</p>}
      {visit.revisitReason && (
        <p className={styles.text}>
          {evidence.askedAgain(visit.revisitReason)}
        </p>
      )}
      {flags.length > 0 && <FlagList flags={flags} />}
    </Detail>
  );
}

function PastDecision({ submission }: { submission: OpenSubmission }) {
  const { completedAt, isOnTime } = submission;
  const time = completedAt && formatDateTime(completedAt);
  return (
    <Card>
      <Detail label={evidence.decision}>
        <p className={styles.strong}>{stateText(submission)}</p>
        {submission.decidedAt && <p>{formatDateTime(submission.decidedAt)}</p>}
        {submission.decisionReason && (
          <p className={styles.text}>{submission.decisionReason}</p>
        )}
        {time && (
          <p>{isOnTime ? evidence.onTime(time) : evidence.late(time)}</p>
        )}
      </Detail>
    </Card>
  );
}
