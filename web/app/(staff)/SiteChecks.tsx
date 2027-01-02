import { Card } from "@/components/Card";
import { Message } from "@/components/Message";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime } from "@/lib/format";
import type { CheckVisit, SiteCheck } from "@/lib/siteChecks";
import { messages } from "@/messages";
import { EvidencePhotos } from "./evidence/[id]/EvidencePhotos";
import styles from "./evidence/Evidence.module.css";

const { siteChecks } = messages;

// The latest one first.
export function SiteChecks({ checks }: { checks: SiteCheck[] }) {
  return checks
    .toReversed()
    .map((check) => <Check key={check.siteCheckId} check={check} />);
}

function Check({ check }: { check: SiteCheck }) {
  return (
    <>
      <Card>
        <div className={styles.section}>
          <SectionTitle
            title={siteChecks.title}
            note={siteChecks.asked(
              check.requestedBy,
              formatDateTime(check.requestedAt),
            )}
          />
          <p>{[check.reason, check.note].filter(Boolean).join(": ")}</p>
          {check.state !== "FINISHED" && (
            <p className={styles.strong}>{siteChecks.states[check.state]}</p>
          )}
          {check.cancelReason && <p>{check.cancelReason}</p>}
          {check.visits.map((visit) => (
            <VisitFacts key={visit.id} visit={visit} />
          ))}
        </div>
      </Card>
      {check.visits.map((visit) => (
        <EvidencePhotos
          key={visit.id}
          title={siteChecks.photo(visit.officer)}
          photos={visit.photos}
        />
      ))}
    </>
  );
}

function VisitFacts({ visit }: { visit: CheckVisit }) {
  const { finding, size, notes } = visit;
  return (
    <>
      <Detail
        label={siteChecks.by(
          visit.officer,
          formatDateTime(visit.finishedAt ?? visit.startedAt),
        )}
      >
        <p className={styles.strong}>
          {finding ? siteChecks.findings[finding] : siteChecks.notSaved}
        </p>
        {size && <p>{siteChecks.sizes[size]}</p>}
        {notes && <p className={styles.text}>{notes}</p>}
      </Detail>
      {(visit.isFarAway || visit.isLocationMissing) && (
        <Message
          title={visit.isFarAway ? siteChecks.farAway : siteChecks.noLocation}
          message={siteChecks.placeNote}
        />
      )}
    </>
  );
}
