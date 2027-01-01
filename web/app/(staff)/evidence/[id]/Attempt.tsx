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
import { Decision } from "./Decision";
import { EvidencePhotos } from "./EvidencePhotos";
import { FlagList } from "./FlagList";

const { evidence } = messages;

interface Props extends ActionProps<RepairDetails> {
  submission: Submission;
  position: number;
}

// One submitted repair with everything that is known about it.
export function Attempt({ submission, position, ...actions }: Props) {
  const { isHidden } = submission;
  return (
    <section className={styles.section} aria-label={evidence.attempt(position)}>
      <SectionTitle
        title={evidence.attempt(position)}
        note={`${evidence.submitted(formatDateTime(submission.receivedAt))} · ${evidence.states[submission.state]}`}
      />
      <div className={styles.photos}>
        <EvidencePhotos
          title={evidence.photos.report}
          photos={[actions.issue.reportPhoto]}
        />
        <EvidencePhotos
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
      {submission.state === "SUBMITTED" ? (
        <Decision {...actions} submission={submission} />
      ) : (
        !isHidden && <PastDecision submission={submission} />
      )}
    </section>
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

function VisitFacts({ visit }: { visit: Visit }) {
  const { finding, lengthM, widthM } = visit;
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
      {lengthM !== null && widthM !== null && (
        <p>{evidence.size(lengthM, widthM)}</p>
      )}
      {visit.notes && <p className={styles.text}>{visit.notes}</p>}
      {visit.differenceReason && (
        <p className={styles.text}>
          {evidence.differs(visit.differenceReason)}
        </p>
      )}
      {visit.isFarAway && <p>{evidence.farAway}</p>}
      {visit.isLocationMissing && <p>{evidence.noLocation}</p>}
    </Detail>
  );
}

function PastDecision({ submission }: { submission: OpenSubmission }) {
  const { completedAt, isOnTime } = submission;
  const time = completedAt && formatDateTime(completedAt);
  return (
    <Card>
      <Detail label={evidence.decision}>
        <p className={styles.strong}>{evidence.states[submission.state]}</p>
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
