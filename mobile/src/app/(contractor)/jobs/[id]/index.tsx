import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import { findJob, type Job, type Submission } from "../../../../api/jobs";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  Message,
  OfflineBanner,
  PlaceCard,
  PriorityPill,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatusPill,
  Timeline,
} from "../../../../components";
import { CitizenAnswers } from "../../../../feedback/CitizenAnswers";
import {
  deadlineReason,
  dueText,
  lastRejection,
  stageOf,
  withQueued,
  workSteps,
  type QueuedJob,
} from "../../../../jobs/job";
import { formatDate, formatDateTime } from "../../../../lib/dates";
import { loadOrSaved } from "../../../../lib/savedCopy";
import { useIsOpen } from "../../../../lib/useIsOpen";
import { useLoad } from "../../../../lib/useLoad";
import { submit, useQueue } from "../../../../offline/queue";

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`job-${id}`, () => findJob(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const items = useQueue();
  const queued = loaded && withQueued(loaded.data.job, items);
  const job = queued?.job;
  return (
    <Screen
      header={<ScreenHeader title="Job" note={job?.reference} />}
      isRefreshing={isLoading && job !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && job && (
          <Message
            title="The job could not be updated"
            message={messageOf(error)}
          />
        )}
        {queued && job && (
          <>
            <Deadline job={job} />
            {job.reopening && (
              <CitizenAnswers
                title="The repair has to be done again"
                reason={job.reopening.reason}
                answers={job.reopening.answers}
              />
            )}
            <Actions {...queued} />
            <Report job={job} />
            <PlaceCard latitude={job.latitude} longitude={job.longitude} />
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

function Actions({ job, isStartWaiting, isRepairWaiting }: QueuedJob) {
  const router = useRouter();
  const stage = stageOf(job);
  if (stage === "toStart") {
    return <StartWork job={job} />;
  }
  if (isRepairWaiting) {
    return (
      <Message
        kind="info"
        icon="schedule"
        title="Repair photos saved on this phone"
        message="They are sent when there is a connection. SMKC counts the time when they arrive."
      />
    );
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
      {isStartWaiting && (
        <Message
          kind="info"
          icon="schedule"
          title="Start saved on this phone"
          message="Work starts for SMKC when this is sent. You can already take photos. They are sent after it."
        />
      )}
      {rejection?.isPartlyRepaired && <RemainingWork submission={rejection} />}
      {rejection && !rejection.isPartlyRepaired && (
        <Message
          title="SMKC did not accept this repair"
          message={rejection.decisionReason ?? undefined}
        />
      )}
      <Button
        size="large"
        icon="camera"
        label={
          rejection && !rejection.isPartlyRepaired
            ? "Resubmit"
            : "Submit repair photos"
        }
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
          onPress={() =>
            router.push(
              `/jobs/${job.issueId}/progress?job=${job.jobId}&about=${job.reference}`,
            )
          }
        />
      )}
      <AppText variant="meta" color="textMuted" align="center">
        SMKC will check and close this job.
      </AppText>
    </>
  );
}

function RemainingWork({ submission }: { submission: Submission }) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Finish the remaining work"
          note="SMKC found this on site"
        />
        {submission.decisionReason && (
          <AppText variant="input">{submission.decisionReason}</AppText>
        )}
        {submission.sitePhotos.map(({ id, photoUrl }) => (
          <IssueImage
            key={id}
            path={photoUrl}
            description="Site photo of SMKC"
            height={220}
          />
        ))}
      </View>
    </Card>
  );
}

function StartWork({ job }: { job: Job }) {
  const isOpen = useIsOpen();
  const [isAsking, setAsking] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();

  async function start() {
    setSaving(true);
    setError(undefined);
    try {
      await submit(
        {
          type: "START",
          issueId: job.issueId,
          jobId: job.jobId,
          startedAt: new Date().toISOString(),
        },
        job.reference,
        isOpen,
      );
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

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
});
