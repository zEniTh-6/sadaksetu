"use client";

import type { FlagType, IssueStatus } from "@sadaksetu/tokens";
import { useState } from "react";
import { Button } from "@/components/Button";
import { DataTable, type Column } from "@/components/DataTable";
import { EmptyState } from "@/components/EmptyState";
import { FlagChip } from "@/components/FlagChip";
import { Photo } from "@/components/PhotoCard";
import { SectionTitle } from "@/components/SectionTitle";
import { Detail, SidePanel } from "@/components/SidePanel";
import { StatusPill } from "@/components/StatusPill";
import { Tabs, type Tab } from "@/components/Tabs";
import styles from "./page.module.css";
import potholePhoto from "./pothole-bus-stop.jpg";

interface SampleReport {
  reference: string;
  title: string;
  place: string;
  status: IssueStatus;
  flags: FlagType[];
  reported: string;
}

const REPORTS: SampleReport[] = [
  {
    reference: "SMKC-8531",
    title: "Pothole near Vishrambag bus stop",
    place: "Vishrambag",
    status: "REPORTED",
    flags: ["LOCATION_MISMATCH", "PENDING_REVIEW"],
    reported: "Today, 09:12",
  },
  {
    reference: "SMKC-8528",
    title: "Broken edge at the market crossing",
    place: "Miraj",
    status: "REPORTED",
    flags: ["VALIDATION_PENDING"],
    reported: "Today, 08:40",
  },
  {
    reference: "SMKC-8510",
    title: "Deep fissure after monsoon drain leak",
    place: "Ganpati Peth",
    status: "ACKNOWLEDGED",
    flags: ["RECURRING"],
    reported: "2 days ago",
  },
  {
    reference: "SMKC-8492",
    title: "Two potholes on VIP Road",
    place: "Kupwad",
    status: "IN_PROGRESS",
    flags: [],
    reported: "6 days ago",
  },
  {
    reference: "SMKC-8319",
    title: "Sunken manhole frame",
    place: "Vishrambag",
    status: "RESOLVED",
    flags: ["DISPUTED"],
    reported: "12 days ago",
  },
];

type Filter = "all" | "new" | "flagged" | "closed";

const FILTERS: Tab<Filter>[] = [
  { key: "all", label: "All" },
  { key: "new", label: "New" },
  { key: "flagged", label: "Flagged", icon: "flag" },
  { key: "closed", label: "Rejected or duplicate" },
];

const MATCHES: Record<Filter, (report: SampleReport) => boolean> = {
  all: () => true,
  new: (report) => report.status === "REPORTED",
  flagged: (report) => report.flags.length > 0,
  closed: () => false,
};

const COLUMNS: Column<SampleReport>[] = [
  { heading: "REFERENCE", cell: (report) => report.reference },
  { heading: "REPORT", cell: (report) => report.title },
  { heading: "AREA", cell: (report) => report.place },
  {
    heading: "STATUS",
    cell: (report) => <StatusPill status={report.status} />,
  },
  { heading: "FLAGS", cell: (report) => <Flags flags={report.flags} /> },
  { heading: "REPORTED", cell: (report) => report.reported },
];

function Flags({ flags }: { flags: FlagType[] }) {
  if (flags.length === 0) {
    return "None";
  }
  return (
    <span className={styles.flags}>
      {flags.map((flag) => (
        <FlagChip key={flag} flag={flag} />
      ))}
    </span>
  );
}

export function ReviewSample() {
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<SampleReport | null>(REPORTS[0]);
  const rows = REPORTS.filter(MATCHES[filter]);
  return (
    <>
      <SectionTitle
        title="Table and side panel"
        note="Select a row to open it"
        actions={
          <Tabs
            label="Filter reports"
            tabs={FILTERS}
            selected={filter}
            onSelect={setFilter}
          />
        }
      />
      <div className={selected ? styles.withPanel : undefined}>
        {rows.length > 0 ? (
          <DataTable
            caption="Sample reports"
            columns={COLUMNS}
            rows={rows}
            rowKey={(report) => report.reference}
            selectedKey={selected?.reference}
            onSelect={setSelected}
          />
        ) : (
          <EmptyState title="No reports here" />
        )}
        {selected && (
          <SidePanel
            title={selected.title}
            note={`Ref #${selected.reference}`}
            onClose={() => setSelected(null)}
            actions={
              <>
                <Button label="Accept" icon="checkCircle" />
                <Button label="Site check" kind="secondary" />
                <Button label="Reject" kind="danger" />
              </>
            }
          >
            <Photo
              source={potholePhoto}
              description="Large pothole beside a kerb on a busy road"
              label="location"
            />
            <Detail label="Status">
              <StatusPill status={selected.status} />
            </Detail>
            <Detail label="Flags">
              <Flags flags={selected.flags} />
            </Detail>
            <Detail label="Area">{selected.place}</Detail>
            <Detail label="Reported">{selected.reported}</Detail>
          </SidePanel>
        )}
      </div>
    </>
  );
}
