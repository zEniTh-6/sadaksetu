import { useState, type ReactNode } from "react";
import { Card } from "@/components/Card";
import { IssueImage } from "@/components/IssueImage";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail } from "@/components/SidePanel";
import { formatDateTime, formatPlace } from "@/lib/format";
import type { RepairPhoto } from "@/lib/repairs";
import { messages } from "@/messages";
import styles from "../Evidence.module.css";

const { evidence, report } = messages;

interface Props {
  title: string;
  photos: RepairPhoto[];
  // Shown in place of the photos if there are none.
  missing?: ReactNode;
}

export function EvidencePhotos({ title, photos, missing }: Props) {
  const [selected, setSelected] = useState(0);
  const photo = photos[selected];
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle title={title} />
        {photo ? (
          <>
            <IssueImage
              path={photo.photoUrl}
              description={title}
              size="large"
            />
            {photos.length > 1 && (
              <div className={styles.previews}>
                {photos.map(({ thumbnailUrl }, index) => (
                  <button
                    key={thumbnailUrl}
                    type="button"
                    className={styles.preview}
                    aria-pressed={index === selected}
                    aria-label={evidence.showPhoto(title, index + 1)}
                    onClick={() => setSelected(index)}
                  >
                    <IssueImage
                      path={thumbnailUrl}
                      description=""
                      size="thumbnail"
                    />
                  </button>
                ))}
              </div>
            )}
            <PhotoFacts photo={photo} />
          </>
        ) : (
          missing
        )}
      </div>
    </Card>
  );
}

function PhotoFacts({ photo }: { photo: RepairPhoto }) {
  const { latitude, longitude, accuracyM, distanceM } = photo;
  return (
    <>
      <Detail label={evidence.taken}>
        {photo.capturedAt
          ? formatDateTime(photo.capturedAt)
          : report.notRecorded}
      </Detail>
      <Detail label={evidence.uploaded}>
        {formatDateTime(photo.receivedAt)}
      </Detail>
      <Detail label={evidence.place}>
        {latitude === null || longitude === null
          ? report.notRecorded
          : formatPlace(latitude, longitude)}
      </Detail>
      <Detail label={evidence.accuracy}>
        {accuracyM === null ? report.notRecorded : evidence.metres(accuracyM)}
      </Detail>
      <Detail label={evidence.distance}>
        {distanceM === null ? report.notRecorded : evidence.metres(distanceM)}
      </Detail>
    </>
  );
}
