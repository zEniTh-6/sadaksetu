import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import {
  findRepairs,
  type NewFinding,
  type OpenSubmission,
  type RepairDetails,
} from "../../../../api/visits";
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
} from "../../../../components";
import { dueText } from "../../../../jobs/job";
import { formatDateTime } from "../../../../lib/dates";
import { loadOrSaved } from "../../../../lib/savedCopy";
import { useLoad } from "../../../../lib/useLoad";
import { submit, useQueue } from "../../../../offline/queue";
import { FindingForm } from "../../../../visits/FindingForm";
import { QueuedPhotos } from "../../../../visits/QueuedPhotos";
import { Flags, Photos, SiteVisit } from "../../../../visits/SiteVisit";
import { decisionText, openVisit, queuedVisit } from "../../../../visits/visit";
import { VoiceNote } from "../../../../report/VoiceNote";

export default function VisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`visit-${id}`, () => findRepairs(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const issue = loaded?.data;
  return (
    <Screen
      header={<ScreenHeader title="Site visit" note={issue?.reference} />}
      isRefreshing={isLoading && issue !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && issue && (
          <Message
            title="The visit could not be updated"
            message={messageOf(error)}
          />
        )}
        {issue && (
          <>
            <Report issue={issue} />
            <PlaceCard latitude={issue.latitude} longitude={issue.longitude} />
            <Repair issue={issue} />
          </>
        )}
        {!issue && isLoading && (
          <EmptyState kind="loading" title="Loading the visit" />
        )}
        {!issue && !isLoading && (
          <EmptyState
            kind="error"
            title="The visit could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Report({ issue }: { issue: RepairDetails }) {
  return (
    <Card>
      <View style={styles.section}>
        <PriorityPill priority={issue.priority} name={issue.priorityName} />
        <AppText color="textMuted">{dueText(issue)}</AppText>
        <SectionTitle title="Reported problem" />
        <IssueImage
          path={issue.photoUrl}
          description="The photo of the report"
          height={220}
        />
        <AppText variant="input">{issue.description}</AppText>
        <VoiceNote voice={issue.voice} reader="OFFICER" />
        <AppText variant="meta" color="textMuted">
          {`Reported ${formatDateTime(issue.createdAt)}`}
        </AppText>
      </View>
    </Card>
  );
}

// The last repair is the only one that can still wait for a visit.
function Repair({ issue }: { issue: RepairDetails }) {
  const router = useRouter();
  const items = useQueue();
  const submission = issue.submissions.at(-1)!;
  const revisitId = issue.waiting?.revisitId ?? null;
  const queued = queuedVisit(
    items,
    (action) =>
      (action.type === "SITE_PHOTO" || action.type === "FINDING") &&
      action.submissionId === submission.id &&
      action.revisitId === revisitId,
  );
  const takePhoto = () =>
    router.push(
      `/visits/${issue.id}/photo?submission=${submission.id}&revisit=${revisitId ?? ""}&about=${issue.reference}`,
    );
  const save = async (finding: NewFinding, isOpen: () => boolean) => {
    await submit(
      {
        type: "FINDING",
        issueId: issue.id,
        submissionId: submission.id,
        revisitId,
        finding,
      },
      issue.reference,
      isOpen,
    );
  };

  if (submission.isHidden) {
    return (
      <>
        <Wait issue={issue} />
        <Message
          kind="info"
          icon="visibilityOff"
          title="The contractor's photos are hidden"
          message={`The repair was submitted on ${formatDateTime(submission.receivedAt)}. Take your own photo first to see it.`}
        />
        <QueuedPhotos {...queued} />
        {issue.mayVerify && queued.photos.length > 0 && !queued.hasFinding && (
          <FindingForm save={save} visits={[]} areVisitsKnown={false} />
        )}
        {issue.mayVerify ? (
          queued.photos.length < issue.maxSitePhotos &&
          !queued.hasFinding && (
            <Button
              kind={queued.photos.length > 0 ? "secondary" : "primary"}
              size="large"
              icon="camera"
              label={
                queued.photos.length > 0
                  ? "Add another site photo"
                  : "Take site photo"
              }
              onPress={takePhoto}
            />
          )
        ) : (
          <Message
            kind="info"
            title="Another Officer has to check this repair"
            message="You assigned this job."
          />
        )}
      </>
    );
  }

  const visit = openVisit(submission, revisitId);
  const canFinish =
    (visit !== undefined || queued.photos.length > 0) && !queued.hasFinding;
  const photoCount = (visit?.photos.length ?? 0) + queued.photos.length;
  const isWaiting = submission.state === "SUBMITTED";
  return (
    <>
      <ContractorRepair submission={submission} />
      {submission.visits.map((entry) => (
        <SiteVisit
          key={entry.id}
          visit={entry}
          placeNote="The Admin has to give a reason to approve the repair."
        />
      ))}
      {!isWaiting && (
        <Message kind="info" icon="check" title={decisionText(submission)} />
      )}
      <QueuedPhotos {...queued} />
      {isWaiting && canFinish && (
        <>
          {photoCount < issue.maxSitePhotos && (
            <Button
              kind="secondary"
              icon="addPhoto"
              label="Add another site photo"
              onPress={takePhoto}
            />
          )}
          <FindingForm key={visit?.id} save={save} visits={submission.visits} />
        </>
      )}
      {isWaiting && !canFinish && !queued.hasFinding && (
        <>
          <Wait issue={issue} />
          {issue.waiting?.waitingFor === "VISIT" ? (
            <Button
              size="large"
              icon="camera"
              label="Take site photo"
              onPress={takePhoto}
            />
          ) : (
            <Button
              kind="secondary"
              icon="camera"
              label="Visit again"
              onPress={takePhoto}
            />
          )}
        </>
      )}
    </>
  );
}

function Wait({ issue: { waiting } }: { issue: RepairDetails }) {
  if (!waiting) {
    return null;
  }
  const since = `Waiting since ${formatDateTime(waiting.waitingSince)}.`;
  if (waiting.waitingFor === "DECISION") {
    return (
      <Message
        kind="info"
        icon="check"
        title="Sent to the Admin"
        message={`The Admin decides about this repair. ${since}`}
      />
    );
  }
  return waiting.revisitReason ? (
    <Message
      title="The Admin asked for another visit"
      message={waiting.revisitReason}
    />
  ) : (
    <AppText color="textMuted">{since}</AppText>
  );
}

function ContractorRepair({ submission }: { submission: OpenSubmission }) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Contractor's repair"
          note={submission.contractor}
        />
        <Photos photos={submission.photos} name="Photo of the contractor" />
        {submission.note && <AppText>{submission.note}</AppText>}
        <Flags flags={submission.flags} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
