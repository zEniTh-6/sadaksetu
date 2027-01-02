import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findMyJobs } from "../../../api/jobs";
import {
  EmptyState,
  Header,
  JobRow,
  Message,
  OfflineBanner,
  Screen,
  SectionTitle,
  Tabs,
  type Tab,
} from "../../../components";
import {
  lastRejection,
  stageOf,
  withQueued,
  type Stage,
} from "../../../jobs/job";
import { loadOrSaved } from "../../../lib/savedCopy";
import { useLoad } from "../../../lib/useLoad";
import { useQueue } from "../../../offline/queue";

type Filter = "all" | Stage;

const loadList = () => loadOrSaved("jobs", findMyJobs);

const FILTERS: Tab<Filter>[] = [
  { key: "all", label: "All" },
  { key: "toStart", label: "To start" },
  { key: "inProgress", label: "In progress" },
  { key: "waiting", label: "Waiting for SMKC" },
];

const STATES: Record<Stage, string> = {
  toStart: "Work not started",
  inProgress: "Work in progress",
  waiting: "SMKC is checking the repair",
};

export default function MyJobsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const { data: loaded, error, isLoading, reload } = useLoad(loadList);
  const items = useQueue();
  const data = loaded?.data.map((job) => withQueued(job, items).job);
  const isIn = (key: Filter) =>
    (data ?? []).filter((job) => key === "all" || stageOf(job) === key);
  const jobs = isIn(filter);
  return (
    <Screen
      header={<Header />}
      isRefreshing={isLoading && data !== undefined}
      onRefresh={reload}
    >
      <View style={styles.title}>
        <SectionTitle title="My jobs" note="Earliest deadline first" />
      </View>
      {data && data.length > 0 && (
        <Tabs
          tabs={FILTERS.map((tab) => ({
            ...tab,
            label: `${tab.label} (${isIn(tab.key).length})`,
          }))}
          selected={filter}
          onSelect={setFilter}
        />
      )}
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && data && (
          <Message
            title="The list could not be updated"
            message={messageOf(error)}
          />
        )}
        {jobs.map((job) => (
          <JobRow
            key={job.issueId}
            job={job}
            state={
              lastRejection(job)
                ? "Repair not accepted, send new photos"
                : STATES[stageOf(job)]
            }
            needsAttention={lastRejection(job) !== undefined}
            onPress={() => router.push(`/jobs/${job.issueId}`)}
          />
        ))}
        {data && jobs.length === 0 && (
          <EmptyState
            title={data.length === 0 ? "No jobs yet" : "No jobs here"}
            message="Jobs appear here when an SMKC Officer assigns them to you."
          />
        )}
        {!data && isLoading && (
          <EmptyState kind="loading" title="Loading your jobs" />
        )}
        {!data && !isLoading && (
          <EmptyState
            kind="error"
            title="Your jobs could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: spacing.md },
  content: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
});
