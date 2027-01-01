import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import {
  findRepairs,
  type OpenSubmission,
  type RepairDetails,
  type RepairFlag,
  type RepairPhoto,
  type Visit,
} from "../../../../api/visits";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  FlagChip,
  IssueImage,
  Message,
  PlaceCard,
  PriorityPill,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../../../../components";
import { dueText } from "../../../../jobs/job";
import { formatDateTime } from "../../../../lib/dates";
import { useLoad } from "../../../../lib/useLoad";
import { FindingForm } from "../../../../visits/FindingForm";
import { decisionText, FINDINGS, openVisit } from "../../../../visits/visit";

export default function VisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(() => findRepairs(id), [id]);
  const { data: issue, error, isLoading, reload } = useLoad(load);
  return (
    <Screen
      header={<ScreenHeader title="Site visit" note={issue?.reference} />}
      isRefreshing={isLoading && issue !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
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
            <Repair issue={issue} onChanged={reload} />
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
        <AppText variant="meta" color="textMuted">
          {`Reported ${formatDateTime(issue.createdAt)}`}
        </AppText>
      </View>
    </Card>
  );
}

// The last repair is the only one that can still wait for a visit.
function Repair({
  issue,
  onChanged,
}: {
  issue: RepairDetails;
  onChanged: () => void;
}) {
  const router = useRouter();
  const submission = issue.submissions.at(-1)!;
  const takePhoto = () =>
    router.push(`/visits/${issue.id}/photo?submission=${submission.id}`);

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
        {issue.mayVerify ? (
          <Button
            size="large"
            icon="camera"
            label="Take site photo"
            onPress={takePhoto}
          />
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

  const visit = openVisit(submission);
  const isWaiting = submission.state === "SUBMITTED";
  return (
    <>
      <ContractorRepair submission={submission} />
      {submission.visits.map((entry) => (
        <SiteVisit key={entry.id} visit={entry} />
      ))}
      {!isWaiting && (
        <Message kind="info" icon="check" title={decisionText(submission)} />
      )}
      {isWaiting && visit && (
        <>
          {visit.photos.length < issue.maxSitePhotos && (
            <Button
              kind="secondary"
              icon="addPhoto"
              label="Add another site photo"
              onPress={takePhoto}
            />
          )}
          <FindingForm
            key={visit.id}
            visit={visit}
            visits={submission.visits}
            onSaved={onChanged}
          />
        </>
      )}
      {isWaiting && !visit && (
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

function SiteVisit({ visit }: { visit: Visit }) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title={visit.isOwn ? "Your site photo" : "Site photo"}
          note={visit.isOwn ? undefined : visit.officer}
        />
        <Photos photos={visit.photos} name="Site photo" />
        <Flags flags={visit.flags} />
        {visit.finding && (
          <AppText variant="labelStrong">{FINDINGS[visit.finding]}</AppText>
        )}
        {(visit.isFarAway || visit.isLocationMissing) && (
          <Message
            kind="info"
            icon="locationOn"
            title={
              visit.isFarAway
                ? "A photo was taken far from the reported place"
                : "A photo has no location"
            }
            message="The Admin has to give a reason to approve the repair."
          />
        )}
      </View>
    </Card>
  );
}

function Flags({ flags }: { flags: RepairFlag[] }) {
  return flags.map(({ id, type, reason }) => (
    <View key={id} style={styles.flag}>
      <FlagChip flag={type} />
      <AppText variant="meta">{reason}</AppText>
    </View>
  ));
}

function Photos({ photos, name }: { photos: RepairPhoto[]; name: string }) {
  return photos.map(({ id, photoUrl, capturedAt, distanceM }, index) => (
    <View key={id} style={styles.flag}>
      <IssueImage
        path={photoUrl}
        description={photos.length > 1 ? `${name} ${index + 1}` : name}
        height={220}
      />
      <AppText variant="meta" color="textMuted">
        {`Taken ${formatDateTime(capturedAt)}, ${
          distanceM === null
            ? "no location"
            : `${distanceM} m from the reported place`
        }`}
      </AppText>
    </View>
  ));
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
  flag: { gap: spacing.xxs },
});
