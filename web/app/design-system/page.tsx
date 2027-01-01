import {
  colors,
  flags,
  icons,
  radius,
  shadows,
  spacing,
  statusPills,
  typography,
  type ColorName,
  type FlagType,
  type IconName,
  type IssueStatus,
} from "@sadaksetu/tokens";
import type { Metadata } from "next";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { FlagChip } from "@/components/FlagChip";
import { Icon } from "@/components/Icon";
import { NumberCard, NumberRow } from "@/components/NumberCard";
import { OfflineBanner } from "@/components/OfflineBanner";
import { PhotoCard } from "@/components/PhotoCard";
import { Screen, type NavItem } from "@/components/Screen";
import { SectionTitle } from "@/components/SectionTitle";
import { StatusPill } from "@/components/StatusPill";
import manholeAfter from "./manhole-after.jpg";
import manholeBefore from "./manhole-before.jpg";
import { FormSample } from "./FormSample";
import { ReviewSample } from "./ReviewSample";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Design system · SadakSetu" };

const NAV: NavItem[] = [
  { label: "Review queue", href: "#review", icon: "inbox", count: 4 },
  { label: "Colours", href: "#colours", icon: "image" },
  { label: "Text", href: "#text", icon: "history" },
  { label: "Buttons and labels", href: "#labels", icon: "flag" },
  { label: "Forms and map", href: "#forms", icon: "assignment" },
  { label: "Cards", href: "#cards", icon: "accountBalance" },
  { label: "States", href: "#states", icon: "cloudOff" },
];

const names = <Name extends string>(values: Record<Name, unknown>) =>
  Object.keys(values) as Name[];

export default function DesignSystemPage() {
  return (
    <Screen
      title="Design system"
      note="Every component of the dashboard, with sample data."
      nav={NAV}
      currentHref="#review"
    >
      <OfflineBanner />
      <section id="review" className={styles.section}>
        <ReviewSample />
      </section>

      <section id="forms" className={styles.section}>
        <FormSample />
      </section>

      <section id="colours" className={styles.section}>
        <SectionTitle title="Colours" note="From packages/tokens" />
        <div className={styles.swatches}>
          {names<ColorName>(colors).map((name) => (
            <div key={name} className={styles.swatch}>
              <span style={{ background: colors[name] }} />
              <p>{name}</p>
              <p className={styles.muted}>{colors[name]}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="text" className={styles.section}>
        <SectionTitle title="Text styles" />
        <Card>
          <div className={styles.texts}>
            {names(typography).map((name) => (
              <div key={name} className={styles.textRow}>
                <span className={styles.muted}>{name}</span>
                <span
                  style={{
                    font: `var(--text-${kebab(name)})`,
                    letterSpacing: `var(--tracking-${kebab(name)})`,
                  }}
                >
                  Pothole near the bus stop · <span lang="mr">रस्ता</span>
                </span>
              </div>
            ))}
          </div>
        </Card>
        <div className={styles.columns}>
          <Card>
            <h3 className={styles.subtitle}>Spacing</h3>
            {names(spacing).map((name) => (
              <div key={name} className={styles.textRow}>
                <span className={styles.muted}>
                  {name} {spacing[name]}
                </span>
                <span className={styles.bar} style={{ width: spacing[name] }} />
              </div>
            ))}
          </Card>
          <Card>
            <h3 className={styles.subtitle}>Corners and shadows</h3>
            <div className={styles.row}>
              {names(radius).map((name) => (
                <span
                  key={name}
                  className={styles.box}
                  style={{ borderRadius: radius[name] }}
                >
                  {name}
                </span>
              ))}
              {names(shadows).map((name) => (
                <span
                  key={name}
                  className={styles.box}
                  style={{ boxShadow: shadows[name] }}
                >
                  {name}
                </span>
              ))}
            </div>
          </Card>
        </div>
      </section>

      <section id="labels" className={styles.section}>
        <SectionTitle title="Buttons, status pills, flag chips and icons" />
        <Card>
          <div className={styles.stack}>
            <div className={styles.row}>
              <Button label="Accept" icon="checkCircle" />
              <Button label="Is it fixed?" kind="positive" icon="thumbUp" />
              <Button label="Share" kind="secondary" icon="share" />
              <Button label="Reject" kind="danger" />
              <Button label="Saving" loading />
              <Button label="Not available" kind="secondary" disabled />
            </div>
            <div className={styles.row}>
              {names<IssueStatus>(statusPills).map((status) => (
                <StatusPill key={status} status={status} />
              ))}
            </div>
            <div className={styles.row}>
              {names<FlagType>(flags).map((flag) => (
                <FlagChip key={flag} flag={flag} />
              ))}
            </div>
            <div className={styles.row}>
              {names<IconName>(icons).map((name) => (
                <span key={name} title={name}>
                  <Icon name={name} size={24} color="textGreen" />
                </span>
              ))}
            </div>
          </div>
        </Card>
      </section>

      <section id="cards" className={styles.section}>
        <SectionTitle title="Number cards" />
        <NumberRow>
          <NumberCard label="Overdue" value={3} href="#cards" />
          <NumberCard
            label="Repairs waiting for a visit"
            value={2}
            note="Oldest: 3 days ago"
            href="#cards"
          />
        </NumberRow>
        <SectionTitle title="Photo card" />
        <div className={styles.columns}>
          <PhotoCard
            status="RESOLVED"
            age="Resolved yesterday"
            photos={[
              {
                source: manholeBefore,
                description: "Broken manhole frame before the repair",
                label: "before",
              },
              {
                source: manholeAfter,
                description: "Level manhole cover after the repair",
                label: "after",
              },
            ]}
            title="Sunken manhole frame level restored"
            place="Ward 12"
            reference="Ref #SMKC-8319"
            update={{
              icon: "verified",
              heading: "PUBLIC WORKS SIGN-OFF",
              text: "Verified by SMKC Officer",
            }}
            actions={
              <>
                <Button label="Open report" kind="positive" />
                <Button label="History" kind="secondary" icon="history" />
              </>
            }
          />
        </div>
      </section>

      <section id="states" className={styles.section}>
        <SectionTitle title="Empty, loading and error" />
        <div className={styles.columns}>
          <EmptyState
            title="Nothing to review"
            message="New reports appear here as soon as citizens send them."
          />
          <EmptyState kind="loading" title="Loading reports" />
          <EmptyState
            kind="error"
            title="Reports could not be loaded"
            message="The server did not answer. Nothing was changed."
            actionLabel="Try again"
          />
        </div>
      </section>
    </Screen>
  );
}

function kebab(name: string): string {
  return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}
