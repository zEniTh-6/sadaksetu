import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import { findRecheck, type Recheck } from "../../../../api/rechecks";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  Message,
  OfflineBanner,
  PlaceCard,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../../../../components";
import { CitizenAnswers } from "../../../../feedback/CitizenAnswers";
import { formatDateTime } from "../../../../lib/dates";
import type { NewFinding } from "../../../../api/visits";
import { loadOrSaved } from "../../../../lib/savedCopy";
import { useLoad } from "../../../../lib/useLoad";
import { submit, useQueue } from "../../../../offline/queue";
import { FindingForm } from "../../../../visits/FindingForm";
import { QueuedPhotos } from "../../../../visits/QueuedPhotos";
import { Photos, SiteVisit } from "../../../../visits/SiteVisit";
import { queuedVisit } from "../../../../visits/visit";
import { VoiceNote } from "../../../../report/VoiceNote";

export default function RecheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`recheck-${id}`, () => findRecheck(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const recheck = loaded?.data;
  return (
    <Screen
      header={
        <ScreenHeader title="Disputed repair" note={recheck?.reference} />
      }
      isRefreshing={isLoading && recheck !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && recheck && (
          <Message
            title="The visit could not be updated"
            message={messageOf(error)}
          />
        )}
        {recheck && (
          <>
            {recheck.isOwnVerification && recheck.state === "OPEN" && (
              <Message
                title="You verified this repair yourself"
                message="If you can, let another Officer check it. You can still do it."
              />
            )}
            <CitizenAnswers
              title="Why it is checked again"
              reason={recheck.reason}
              answers={recheck.answers}
            />
            <Visit recheck={recheck} />
            <PlaceCard
              latitude={recheck.latitude}
              longitude={recheck.longitude}
            />
            <Repair recheck={recheck} />
          </>
        )}
        {!recheck && isLoading && (
          <EmptyState kind="loading" title="Loading the visit" />
        )}
        {!recheck && !isLoading && (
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

function Visit({ recheck }: { recheck: Recheck }) {
  const router = useRouter();
  const items = useQueue();
  const { reinspectionId, state, visits } = recheck;
  const own = visits.find(({ isOwn }) => isOwn);
  const queued = queuedVisit(
    items,
    (action) =>
      "reinspectionId" in action && action.reinspectionId === reinspectionId,
  );
  const hasPhoto = own !== undefined || queued.photos.length > 0;
  const photoCount = (own?.photos.length ?? 0) + queued.photos.length;
  const takePhoto = () =>
    router.push(`/rechecks/${reinspectionId}/photo?about=${recheck.reference}`);
  const save = async (
    { finding, notes }: NewFinding,
    isOpen: () => boolean,
  ) => {
    await submit(
      { type: "RECHECK_FINDING", reinspectionId, finding: { finding, notes } },
      recheck.reference,
      isOpen,
    );
  };
  return (
    <>
      {visits.map((visit) => (
        <SiteVisit
          key={visit.id}
          visit={visit}
          placeNote="The Admin sees this next to the finding."
        />
      ))}
      <QueuedPhotos {...queued} />
      {state === "FINISHED" && (
        <Message
          kind="info"
          icon="check"
          title="This check is finished"
          message="The Admin decides about the dispute."
        />
      )}
      {state === "CANCELLED" && (
        <Message
          kind="info"
          icon="close"
          title="This check was cancelled"
          message="The issue was reopened, so no visit is needed."
        />
      )}
      {state === "OPEN" && !hasPhoto && (
        <>
          <AppText color="textMuted">
            {`Waiting since ${formatDateTime(recheck.waitingSince)}.`}
          </AppText>
          <Button
            size="large"
            icon="camera"
            label="Take site photo"
            onPress={takePhoto}
          />
        </>
      )}
      {state === "OPEN" && hasPhoto && !queued.hasFinding && (
        <>
          {photoCount < recheck.maxSitePhotos && (
            <Button
              kind="secondary"
              icon="addPhoto"
              label="Add another site photo"
              onPress={takePhoto}
            />
          )}
          <FindingForm
            save={save}
            // The Admin compares the findings, so a difference needs no reason.
            visits={[]}
          />
        </>
      )}
    </>
  );
}

function Repair({ recheck }: { recheck: Recheck }) {
  return (
    <>
      <Card>
        <View style={styles.section}>
          <SectionTitle title="Reported problem" />
          <IssueImage
            path={recheck.photoUrl}
            description="The photo of the report"
            height={220}
          />
          <AppText variant="input">{recheck.description}</AppText>
          <VoiceNote voice={recheck.voice} reader="OFFICER" />
          <AppText variant="meta" color="textMuted">
            {`Reported ${formatDateTime(recheck.createdAt)}`}
          </AppText>
        </View>
      </Card>
      <Card>
        <View style={styles.section}>
          <SectionTitle title="Approved repair" />
          <Photos
            photos={recheck.repairPhotos}
            name="Photo of the contractor"
          />
        </View>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
