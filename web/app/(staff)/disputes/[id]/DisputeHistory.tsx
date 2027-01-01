import { Card } from "@/components/Card";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import type { PastDispute, Reinspection } from "@/lib/disputes";
import { formatDateTime } from "@/lib/format";
import { messages } from "@/messages";
import { VisitFacts } from "../../evidence/[id]/Attempt";
import { EvidencePhotos } from "../../evidence/[id]/EvidencePhotos";
import styles from "../../evidence/Evidence.module.css";

const { disputes, evidence } = messages;

// What was done about this dispute, and about earlier ones of this issue.
export function DisputeHistory({ entries }: { entries: PastDispute[] }) {
  const shown = entries.filter(
    ({ decision, reinspections }) => decision || reinspections.length > 0,
  );
  return shown.toReversed().map((entry) => (
    <section key={entry.id} className={styles.section}>
      <SectionTitle title={disputes.opened(formatDateTime(entry.openedAt))} />
      {entry.decision && (
        <Card>
          <Detail
            label={disputes.decidedBy(
              entry.decidedBy!,
              formatDateTime(entry.decidedAt!),
            )}
          >
            <p className={styles.strong}>
              {disputes.decisions[entry.decision]}
            </p>
            <p className={styles.text}>{entry.reason}</p>
          </Detail>
        </Card>
      )}
      {entry.reinspections.toReversed().map((reinspection) => (
        <ReinspectionFacts key={reinspection.id} reinspection={reinspection} />
      ))}
    </section>
  ));
}

function ReinspectionFacts({ reinspection }: { reinspection: Reinspection }) {
  const { reason, askedAt, cancelledAt, visits } = reinspection;
  return (
    <div className={styles.columns}>
      <Card>
        <div className={styles.section}>
          <Detail label={disputes.inspectionAsked(formatDateTime(askedAt))}>
            <p className={styles.text}>{reason}</p>
            {cancelledAt && (
              <p className={styles.strong}>
                {disputes.inspectionCancelled(formatDateTime(cancelledAt))}
              </p>
            )}
          </Detail>
          {visits.map((visit) => (
            <VisitFacts key={visit.id} visit={visit} />
          ))}
        </div>
      </Card>
      {visits.some(({ photos }) => photos.length > 0) && (
        <EvidencePhotos
          title={evidence.photos.officer}
          photos={visits.flatMap(({ photos }) => photos)}
        />
      )}
    </div>
  );
}
