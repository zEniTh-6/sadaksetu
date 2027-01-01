"use client";

import { statusPills } from "@sadaksetu/tokens";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/EmptyState";
import { NumberCard, NumberRow } from "@/components/NumberCard";
import { SectionTitle } from "@/components/SectionTitle";
import { formatAge } from "@/lib/format";
import {
  getOverview,
  type IssueListName,
  type Overview,
  type Queue,
} from "@/lib/overview";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";
import { useRefresh } from "@/session/UnreadProvider";
import { NotLoaded } from "../NotLoaded";
import { RefreshButton } from "../RefreshButton";
import styles from "../evidence/Evidence.module.css";
import { WorkloadTable } from "./WorkloadTable";

const { overview } = messages;

const issuesHref = (list: IssueListName) => `/overview/issues?list=${list}`;

export function Numbers() {
  const { data, error, reload, refresh } = useLoad(getOverview);
  useRefresh(refresh);
  if (!data) {
    return <NotLoaded title={overview.failed} error={error} onRetry={reload} />;
  }
  return (
    <div className={styles.page}>
      <LateWork data={data} onRefresh={reload} />
      <Checks data={data} />
      <Queues data={data} />
      <Statuses data={data} />
      <Section title={overview.officers} note={overview.officersNote}>
        {data.officers.length === 0 ? (
          <EmptyState title={overview.noOfficers} />
        ) : (
          <WorkloadTable
            people="officer"
            rows={data.officers.map(({ fullName, ...row }) => ({
              ...row,
              name: fullName,
            }))}
          />
        )}
      </Section>
      <Section title={overview.contractors} note={overview.contractorsNote}>
        {data.contractors.length === 0 ? (
          <EmptyState title={overview.noContractors} />
        ) : (
          <WorkloadTable
            people="contractor"
            rows={data.contractors.map(({ companyName, ...row }) => ({
              ...row,
              name: companyName,
            }))}
          />
        )}
      </Section>
    </div>
  );
}

function Section({
  title,
  note,
  actions,
  children,
}: {
  title: string;
  note?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} aria-label={title}>
      <SectionTitle title={title} note={note} actions={actions} />
      {children}
    </section>
  );
}

function LateWork({
  data,
  onRefresh,
}: {
  data: Overview;
  onRefresh: () => void;
}) {
  return (
    <Section
      title={overview.late}
      note={overview.lateNote}
      actions={<RefreshButton onClick={onRefresh} />}
    >
      <NumberRow>
        <NumberCard
          label={overview.overdue}
          value={data.jobs.OVERDUE}
          href="/escalations"
        />
        <NumberCard
          label={overview.overduePaused}
          value={data.jobs.OVERDUE_PAUSED}
          href="/escalations?show=paused"
        />
        <NumberCard
          label={overview.noOfficer}
          value={data.jobs.NO_OFFICER}
          href="/overview/jobs?list=NO_OFFICER"
        />
      </NumberRow>
    </Section>
  );
}

function QueueCard({
  label,
  queue: { count, oldest },
  href,
}: {
  label: string;
  queue: Queue;
  href: string;
}) {
  return (
    <NumberCard
      label={label}
      value={count}
      note={oldest ? overview.oldest(formatAge(oldest)) : undefined}
      href={href}
    />
  );
}

function Checks({ data: { queues, decisions, disputes } }: { data: Overview }) {
  return (
    <Section title={overview.checks}>
      <NumberRow>
        <QueueCard
          label={overview.visits}
          queue={queues.WAITING_VISIT}
          href={issuesHref("WAITING_VISIT")}
        />
        <QueueCard
          label={overview.decisions}
          queue={decisions}
          href="/repairs"
        />
        <QueueCard
          label={overview.disputes}
          queue={disputes}
          href="/disputes"
        />
        <QueueCard
          label={overview.rechecks}
          queue={queues.WAITING_RECHECK}
          href={issuesHref("WAITING_RECHECK")}
        />
      </NumberRow>
    </Section>
  );
}

function Queues({ data: { queues } }: { data: Overview }) {
  return (
    <Section title={overview.queues} note={overview.queuesNote}>
      <NumberRow>
        <QueueCard
          label={overview.toReview}
          queue={queues.REPORTED}
          href={issuesHref("REPORTED")}
        />
        <QueueCard
          label={overview.toPrioritise}
          queue={queues.TO_PRIORITISE}
          href={issuesHref("TO_PRIORITISE")}
        />
        <QueueCard
          label={overview.toAssign}
          queue={queues.TO_ASSIGN}
          href={issuesHref("TO_ASSIGN")}
        />
      </NumberRow>
    </Section>
  );
}

function Statuses({ data: { statuses } }: { data: Overview }) {
  return (
    <Section title={overview.statuses} note={overview.statusesNote}>
      <NumberRow>
        {(["REPORTED", "ACKNOWLEDGED", "IN_PROGRESS", "RESOLVED"] as const).map(
          (status) => (
            <NumberCard
              key={status}
              label={statusPills[status].label}
              value={statuses[status]}
              href={issuesHref(status)}
            />
          ),
        )}
        <NumberCard
          label={overview.closed}
          value={statuses.CLOSED}
          href={issuesHref("CLOSED")}
        />
      </NumberRow>
    </Section>
  );
}
