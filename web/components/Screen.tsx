import type { IconName } from "@sadaksetu/tokens";
import Link from "next/link";
import type { ReactNode } from "react";
import { messages } from "@/messages";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";
import styles from "./Screen.module.css";

const MOST_SHOWN = 99;

export interface NavItem {
  label: string;
  href: string;
  icon: IconName;
  count?: number;
}

interface Props {
  title: string;
  note?: string;
  nav: NavItem[];
  currentHref: string;
  back?: { label: string; href: string };
  account?: { name: string; role: string; onSignOut: () => void };
  // The bell, with the number of unread messages.
  inbox?: { href: string; unread: number };
  // Beside the title.
  actions?: ReactNode;
  children: ReactNode;
}

export function Screen({
  title,
  note,
  nav,
  currentHref,
  back,
  account,
  inbox,
  actions,
  children,
}: Props) {
  return (
    <div className={styles.screen}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.logo}>
            <Icon name="accountBalance" size={20} />
          </span>
          <div>
            <p className={styles.name}>{messages.app.name}</p>
            <p className={styles.city}>{messages.app.city}</p>
          </div>
        </div>
        <nav className={styles.nav} aria-label={messages.app.navigation}>
          {nav.map(({ label, href, icon, count }) => (
            <Link
              key={href}
              href={href}
              className={styles.link}
              aria-current={href === currentHref ? "page" : undefined}
            >
              <Icon name={icon} size={20} />
              {label}
              {count !== undefined && (
                <span className={styles.count}>{count}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className={styles.trees}>
          <Illustration />
        </div>
        {account && (
          <div className={styles.account}>
            <div>
              <p className={styles.accountName}>{account.name}</p>
              <p className={styles.city}>{account.role}</p>
            </div>
            <Button
              label={messages.account.signOut}
              icon="logout"
              kind="secondary"
              onClick={account.onSignOut}
            />
          </div>
        )}
      </aside>
      <main className={styles.main}>
        <header className={styles.header}>
          <div>
            {back && (
              <Link href={back.href} className={styles.back}>
                <Icon name="arrowBack" size={16} />
                {back.label}
              </Link>
            )}
            <h1 className={styles.title}>{title}</h1>
            {note && <p className={styles.note}>{note}</p>}
          </div>
          <div className={styles.side}>
            {actions}
            {inbox && (
              <Link
                href={inbox.href}
                className={styles.bell}
                aria-label={messages.inbox.bell(inbox.unread)}
                aria-current={inbox.href === currentHref ? "page" : undefined}
              >
                <Icon name="notifications" size={20} />
                {inbox.unread > 0 && (
                  <span className={styles.unread}>
                    {inbox.unread > MOST_SHOWN
                      ? `${MOST_SHOWN}+`
                      : inbox.unread}
                  </span>
                )}
              </Link>
            )}
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
