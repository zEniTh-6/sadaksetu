"use client";

import { Card } from "@/components/Card";
import { EmptyState } from "@/components/EmptyState";
import { SectionTitle } from "@/components/SectionTitle";
import { Timeline } from "@/components/Timeline";
import { formatDateTime } from "@/lib/format";
import { getRepairMismatches } from "@/lib/repairs";
import { useLoad } from "@/lib/useLoad";
import { messages } from "@/messages";

import styles from "./Overview.module.css";

const { overview } = messages;

export function RepairMismatches() {
  const { data, error, reload } = useLoad(getRepairMismatches);

  if (error) {
    return (
      <EmptyState
        kind="error"
        title={overview.failed}
        message={error}
        actionLabel={messages.common.retry}
        onAction={reload}
      />
    );
  }
  if (!data) {
    return <EmptyState kind="loading" title={messages.common.loading} />;
  }
  if (data.length === 0) {
    return (
      <EmptyState
        title={overview.noMismatches}
        message={overview.noMismatchesNote}
      />
    );
  }
  return (
    <Card>
      <div className={styles.section}>
        <SectionTitle
          title={overview.mismatches}
          note={overview.mismatchesNote}
        />
        <Timeline
          steps={data.map((mismatch) => ({
            title: overview.mismatch(mismatch.reference, mismatch.contractor),
            time: formatDateTime(mismatch.raisedAt),
            text: overview.foundBy(
              mismatch.officer,
              overview.states[mismatch.submissionState],
            ),
            icon: "flag",
          }))}
        />
      </div>
    </Card>
  );
}
