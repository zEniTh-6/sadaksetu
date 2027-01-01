import type { ClosureType, IconName, IssueStatus } from "@sadaksetu/tokens";
import Link from "next/link";
import { messages } from "@/messages";
import { Icon } from "./Icon";
import styles from "./InboxRow.module.css";
import { StatusPill } from "./StatusPill";

interface Props {
  icon: IconName;
  title: string;
  text?: string;
  age: string;
  time: string;
  isUnread: boolean;
  issue?: {
    reference: string;
    status: IssueStatus;
    closureType: ClosureType | null;
  };
  links: { label: string; href: string }[];
  // Called when one of the links is opened.
  onOpen: () => void;
}

export function InboxRow({
  icon,
  title,
  text,
  age,
  time,
  isUnread,
  issue,
  links,
  onOpen,
}: Props) {
  return (
    <article className={`${styles.row} ${isUnread ? styles.unread : ""}`}>
      <span className={styles.icon}>
        <Icon name={icon} size={20} />
      </span>
      <div className={styles.texts}>
        <div className={styles.top}>
          <h2 className={styles.title}>{title}</h2>
          {isUnread && <span className={styles.new}>{messages.inbox.new}</span>}
          <time className={styles.age} dateTime={time}>
            {age}
          </time>
        </div>
        {text && <p>{text}</p>}
        <div className={styles.bottom}>
          {issue && (
            <>
              <span className={styles.reference}>{issue.reference}</span>
              <StatusPill
                status={issue.status}
                closure={issue.closureType ?? undefined}
              />
            </>
          )}
          {links.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              className={styles.link}
              onClick={onOpen}
            >
              {label}
              <Icon name="arrowForward" size={16} />
            </Link>
          ))}
        </div>
      </div>
    </article>
  );
}
