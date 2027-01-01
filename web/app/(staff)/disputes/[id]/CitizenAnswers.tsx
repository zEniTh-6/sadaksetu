import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import type {
  AskedPerson,
  CitizenAnswer,
  DisputeDetails,
} from "@/lib/disputes";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/messages";
import { EvidencePhotos } from "../../evidence/[id]/EvidencePhotos";
import styles from "../../evidence/Evidence.module.css";

const { disputes } = messages;

type Dispute = DisputeDetails["dispute"];

export function CitizenAnswers({ dispute }: { dispute: Dispute }) {
  const { people, answerUntil, decisions } = dispute;
  const decidedAt = decisions.at(-1)!.decidedAt;
  const photos = people.flatMap((person) =>
    person.answers.flatMap(({ id, photo }) =>
      photo ? [{ id, photo, person }] : [],
    ),
  );
  return (
    <section className={styles.section} aria-label={disputes.people}>
      <SectionTitle
        title={disputes.people}
        note={
          answerUntil
            ? disputes.answerUntil(formatDateTime(answerUntil))
            : undefined
        }
      />
      <Card>
        <div className={styles.columns}>
          {people.map((person, index) => (
            <Detail key={index} label={nameOf(person)}>
              {person.answers.length === 0 && <p>{disputes.notYet}</p>}
              {person.answers.toReversed().map((answer, position) => (
                <AnswerText
                  key={answer.id}
                  answer={answer}
                  isLatest={position === 0}
                  isLater={decidedAt !== null && answer.sentAt > decidedAt}
                />
              ))}
            </Detail>
          ))}
        </div>
      </Card>
      {photos.length > 0 && (
        <div className={styles.photos}>
          {photos.map(({ id, photo, person }) => (
            <div key={id} className={styles.section}>
              <EvidencePhotos
                title={disputes.photoOf(person.fullName)}
                photos={[photo]}
              />
              {photo.isFarAway && <p>{disputes.farAway}</p>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function nameOf({ fullName, isReporter }: AskedPerson): string {
  return `${fullName}, ${isReporter ? disputes.reporter : disputes.supporter}`;
}

interface AnswerProps {
  answer: CitizenAnswer;
  isLatest: boolean;
  isLater: boolean;
}

function AnswerText({ answer, isLatest, isLater }: AnswerProps) {
  const { reason, sentAt } = answer;
  const name = disputes.answers[answer.answer];
  return (
    <>
      <p className={isLatest ? styles.strong : undefined}>
        {reason ? `${name}: ${disputes.reasons[reason]}` : name}
      </p>
      <p>
        {formatDateTime(sentAt)}
        {isLater && answer.answer !== "NO_RESPONSE"
          ? ` · ${disputes.afterDecision}`
          : ""}
      </p>
    </>
  );
}
