import type { IconName, IssueStatus } from "@sadaksetu/tokens";
import Image, { type StaticImageData } from "next/image";
import type { ReactNode } from "react";
import { messages } from "@/messages";
import { Card } from "./Card";
import { Icon } from "./Icon";
import styles from "./PhotoCard.module.css";
import { StatusPill } from "./StatusPill";

const LABELS = {
  location: messages.photo.locationRecorded,
  before: messages.photo.before,
  after: messages.photo.after,
};

interface PhotoProps {
  source: StaticImageData;
  description: string;
  label?: keyof typeof LABELS;
}

export function Photo({ source, description, label }: PhotoProps) {
  return (
    <figure className={styles.photo}>
      <Image src={source} alt={description} className={styles.image} />
      {label && (
        <figcaption className={`${styles.label} ${styles[label]}`}>
          {label === "location" && (
            <Icon name="pinDrop" size={13} color="gold" />
          )}
          {LABELS[label]}
        </figcaption>
      )}
    </figure>
  );
}

interface Props {
  status: IssueStatus;
  age: string;
  photos: PhotoProps[];
  title: string;
  place: string;
  reference: string;
  update?: { icon: IconName; heading: string; text: string };
  actions?: ReactNode;
}

export function PhotoCard({
  status,
  age,
  photos,
  title,
  place,
  reference,
  update,
  actions,
}: Props) {
  return (
    <Card>
      <div className={styles.top}>
        <StatusPill status={status} />
        <span className={styles.meta}>{age}</span>
      </div>
      <div className={styles.photos}>
        {photos.map((photo) => (
          <Photo key={photo.description} {...photo} />
        ))}
      </div>
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.meta}>
        <Icon name="locationOn" size={16} color="textGreen" />
        {place}
        <span className={styles.separator} />
        {reference}
      </p>
      {update && (
        <div className={styles.update}>
          <span className={styles.updateIcon}>
            <Icon name={update.icon} size={16} />
          </span>
          <div>
            <p className={styles.updateHeading}>{update.heading}</p>
            <p>{update.text}</p>
          </div>
        </div>
      )}
      {actions && <div className={styles.actions}>{actions}</div>}
    </Card>
  );
}
