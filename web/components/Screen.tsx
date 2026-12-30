import type { IconName } from "@sadaksetu/tokens";
import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";
import styles from "./Screen.module.css";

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
  children: ReactNode;
}

export function Screen({ title, note, nav, currentHref, children }: Props) {
  return (
    <div className={styles.screen}>
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.logo}>
            <Icon name="accountBalance" size={20} />
          </span>
          <div>
            <p className={styles.name}>SadakSetu</p>
            <p className={styles.city}>SMKC • सांगली</p>
          </div>
        </div>
        <nav className={styles.nav} aria-label="Main">
          {nav.map(({ label, href, icon, count }) => (
            <a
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
            </a>
          ))}
        </nav>
        <div className={styles.trees}>
          <Illustration />
        </div>
      </aside>
      <main className={styles.main}>
        <header>
          <h1 className={styles.title}>{title}</h1>
          {note && <p className={styles.note}>{note}</p>}
        </header>
        {children}
      </main>
    </div>
  );
}
