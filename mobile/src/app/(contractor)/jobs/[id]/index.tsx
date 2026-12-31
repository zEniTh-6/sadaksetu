import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import { findJob, startWork, type Job } from "../../../../api/jobs";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  MapPicker,
  Message,
  PriorityPill,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatusPill,
  Timeline,
} from "../../../../components";
import {
  deadlineReason,
  dueText,
  lastRejection,
  stageOf,
  workSteps,
} from "../../../../jobs/job";
import { openDirections } from "../../../../jobs/openDirections";
import { formatDate, formatDateTime } from "../../../../lib/dates";
import { useLoad } from "../../../../lib/useLoad";

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => findJob(id), [id]);
  const { data, error, isLoading, reload } = useLoad(load);
  const job = data?.job;
  return (
    <Screen
      header={<ScreenHeader title="Job" note={job?.reference} />}
      isRefreshing={isLoading && job !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {error !== undefined && job && (
          <Message
            title="The job could not be updated"
            message={messageOf(error)}
          />
        )}
        {job && (
          <>
            <Deadline job={job} />
            <Actions job={job} onChanged={reload} />
            <Report job={job} />
            <Place job={job} />
            {job.startedAt && (
              <Card>
                <View style={styles.section}>
                  <SectionTitle title="Work so far" />
                  <Timeline steps={workSteps(job)} />
                </View>
              </Card>
            )}
          </>
        )}
        {!job && isLoading && (
          <EmptyState kind="loading" title="Loading the job" />
        )}
        {!job && !isLoading && (
          <EmptyState
            kind="error"
            title="The job could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Deadline({ job }: { job: Job }) {
  const reason = deadlineReason(job);
  return (
    <Card>
      <View style={styles.section}>
        <View style={styles.pills}>
          <StatusPill status={job.status} />
          <PriorityPill priority={job.priority} name={job.priorityName} />
        </View>
        <AppText
          variant="title"
          color={job.isOverdue && !job.isPaused ? "danger" : "textDark"}
        >
          {dueText(job)}
        </AppText>
        <AppText color="textMuted">
          {`Deadline: ${formatDate(job.deadline)}`}
        </AppText>
        {reason && <AppText color="textMuted">{reason}</AppText>}
      </View>
    </Card>
  );
}

function Actions({ job, onChanged }: { job: Job; onChanged: () => void }) {
  const router = useRouter();
  const stage = stageOf(job);
  if (stage === "toStart") {
    return <StartWork job={job} onStarted={onChanged} />;
  }
  if (stage === "waiting") {
    return (
      <Message
        kind="info"
        icon="schedule"
        title="Repair photos sent"
        message="SMKC will check and close this job."
      />
    );
  }

  const rejection = lastRejection(job);
  const openRepair = () => router.push(`/jobs/${job.issueId}/repair`);
  return (
    <>
      {rejection && (
        <Message
          title="SMKC did not accept this repair"
          message={rejection.decisionReason ?? undefined}
        />
      )}
      <Button
        size="large"
        icon="camera"
        label={rejection ? "Resubmit" : "Submit repair photos"}
        onPress={openRepair}
      />
      {job.isMultiDay && (
        <Button
          kind="secondary"
          icon="addPhoto"
          label={
            job.hasPhotoToday
              ? "Add another progress photo"
              : "Add today's progress photo"
          }
          onPress={() => router.push(`/jobs/${job.issueId}/progress`)}
        />
      )}
      <AppText variant="meta" color="textMuted" align="center">
        SMKC will check and close this job.
      </AppText>
    </>
  );
}

function StartWork({ job, onStarted }: { job: Job; onStarted: () => void }) {
  const [isAsking, setAsking] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();

  async function start() {
    setSaving(true);
    setError(undefined);
    try {
      await startWork(job.issueId);
      onStarted();
    } catch (problem) {
      setError(problem);
    } finally {
      setSaving(false);
    }
  }

  if (!isAsking) {
    return (
      <Button size="large" label="Start work" onPress={() => setAsking(true)} />
    );
  }
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle title="Start work now?" />
        <AppText>
          Start only when your team is at the place. SMKC sees that the work has
          started.
        </AppText>
        {error !== undefined && (
          <Message
            title="The work was not started"
            message={messageOf(error)}
          />
        )}
        <Button
          size="large"
          label="Yes, start work"
          loading={isSaving}
          onPress={start}
        />
        <Button
          kind="secondary"
          label="Not yet"
          disabled={isSaving}
          onPress={() => setAsking(false)}
        />
      </View>
    </Card>
  );
}

function Report({ job }: { job: Job }) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle title="Reported problem" />
        <IssueImage
          path={job.photoUrl}
          description="The photo of the report"
          height={220}
        />
        <AppText variant="input">{job.description}</AppText>
        <AppText variant="meta" color="textMuted">
          {`Reported ${formatDateTime(job.reportedAt)}`}
        </AppText>
        {job.instructions && (
          <>
            <AppText variant="labelStrong" color="textDark">
              Instructions from SMKC
            </AppText>
            <AppText>{job.instructions}</AppText>
          </>
        )}
      </View>
    </Card>
  );
}

function Place({ job }: { job: Job }) {
  const [hasFailed, setFailed] = useState(false);
  const { latitude, longitude } = job;
  // The map moves only when the place changes, not on every render.
  const [pin] = useState({ latitude, longitude });
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Place"
          note={`${latitude.toFixed(5)}, ${longitude.toFixed(5)}`}
        />
        <MapPicker pin={pin} />
        {hasFailed && (
          <Message
            title="No map app was found"
            message="Use the numbers above to find the place."
          />
        )}
        <Button
          kind="secondary"
          icon="nearMe"
          label="Directions"
          onPress={() => openDirections(pin).catch(() => setFailed(true))}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
});
