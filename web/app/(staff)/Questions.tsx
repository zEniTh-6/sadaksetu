import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type { Question } from "@/lib/issues";
import { messages } from "@/messages";
import styles from "./evidence/Evidence.module.css";

const { report } = messages;

export function Questions({ questions }: { questions: Question[] }) {
  return (
    questions.length > 0 && (
      <Card>
        <div className={styles.section}>
          <SectionTitle title={report.questions} />
          {questions.toReversed().map((entry) => (
            <Detail
              key={entry.id}
              label={report.askedAt(formatDateTime(entry.createdAt))}
            >
              <p className={styles.text}>{entry.question}</p>
              <p className={styles.strong}>
                {entry.answer
                  ? report.answer
                  : entry.isUnanswered
                    ? report.neverAnswered
                    : report.noAnswer}
              </p>
              {entry.answer && <p className={styles.text}>{entry.answer}</p>}
              {entry.photo && (
                <IssueImage
                  path={entry.photo.photoUrl}
                  description={report.answerPhoto}
                  size="large"
                />
              )}
            </Detail>
          ))}
        </div>
      </Card>
    )
  );
}
