import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../../api/client";
import {
  findSiteCheck,
  type CheckVisit,
  type NewCheckFinding,
  type SiteCheck,
} from "../../../../api/siteChecks";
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
import { formatDateTime } from "../../../../lib/dates";
import { loadOrSaved } from "../../../../lib/savedCopy";
import { useLoad } from "../../../../lib/useLoad";
import { submit, useQueue } from "../../../../offline/queue";
import { CheckForm } from "../../../../visits/CheckForm";
import { QueuedPhotos } from "../../../../visits/QueuedPhotos";
import { Photos } from "../../../../visits/SiteVisit";
import { CHECK_FINDINGS, SIZES } from "../../../../visits/siteCheck";
import { queuedVisit } from "../../../../visits/visit";
import { VoiceNote } from "../../../../report/VoiceNote";

export default function SiteCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`site-check-${id}`, () => findSiteCheck(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const check = loaded?.data;
  return (
    <Screen
      header={<ScreenHeader title="Report to check" note={check?.reference} />}
      isRefreshing={isLoading && check !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && check && (
          <Message
            title="The check could not be updated"
            message={messageOf(error)}
          />
        )}
        {check && (
          <>
            <Report check={check} />
            <PlaceCard
              latitude={check.latitude}
              longitude={check.longitude}
              phone={check.reporterPhone}
            />
            <Visit check={check} />
          </>
        )}
        {!check && isLoading && (
          <EmptyState kind="loading" title="Loading the check" />
        )}
        {!check && !isLoading && (
          <EmptyState
            kind="error"
            title="The check could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Report({ check }: { check: SiteCheck }) {
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title="Why it is checked"
          note={`Since ${formatDateTime(check.requestedAt)}`}
        />
        <AppText>{check.reason}</AppText>
        {check.note && <AppText>{check.note}</AppText>}
        <SectionTitle title="Photo from the citizen" />
        <IssueImage
          path={check.photoUrl}
          description="The photo of the report"
          height={220}
        />
        <AppText variant="input">{check.description}</AppText>
        <VoiceNote voice={check.voice} reader="OFFICER" />
        <AppText variant="meta" color="textMuted">
          {`Reported ${formatDateTime(check.createdAt)}`}
        </AppText>
      </View>
    </Card>
  );
}

function Visit({ check }: { check: SiteCheck }) {
  const router = useRouter();
  const items = useQueue();
  const { siteCheckId, state, visits } = check;
  const own = visits.find(({ isOwn }) => isOwn);
  const queued = queuedVisit(
    items,
    (action) => "siteCheckId" in action && action.siteCheckId === siteCheckId,
  );
  const photoCount = (own?.photos.length ?? 0) + queued.photos.length;
  const save = async (finding: NewCheckFinding, isOpen: () => boolean) => {
    await submit(
      { type: "CHECK_FINDING", siteCheckId, finding },
      check.reference,
      isOpen,
    );
  };
  return (
    <>
      {visits.map((visit) => (
        <VisitCard key={visit.id} visit={visit} />
      ))}
      <QueuedPhotos {...queued} />
      {state === "FINISHED" && (
        <Message
          kind="info"
          icon="check"
          title="This check is finished"
          message="An Officer decides about the report on the dashboard."
        />
      )}
      {state === "CANCELLED" && (
        <Message
          kind="info"
          icon="close"
          title="This check is no longer needed"
          message={check.cancelReason ?? undefined}
        />
      )}
      {state === "OPEN" && !queued.hasFinding && (
        <>
          {photoCount < check.maxSitePhotos && (
            <Button
              kind={photoCount > 0 ? "secondary" : "primary"}
              size="large"
              icon="camera"
              label={
                photoCount > 0 ? "Add another site photo" : "Take site photo"
              }
              onPress={() =>
                router.push(
                  `/site-checks/${siteCheckId}/photo?about=${check.reference}`,
                )
              }
            />
          )}
          {photoCount > 0 && <CheckForm save={save} />}
        </>
      )}
    </>
  );
}

function VisitCard({ visit }: { visit: CheckVisit }) {
  const { finding, size, notes } = visit;
  return (
    <Card>
      <View style={styles.section}>
        <SectionTitle
          title={visit.isOwn ? "Your site photo" : "Site photo"}
          note={visit.isOwn ? undefined : visit.officer}
        />
        <Photos photos={visit.photos} name="Site photo" />
        {finding && (
          <AppText variant="labelStrong">
            {[CHECK_FINDINGS[finding], size && SIZES[size].name]
              .filter(Boolean)
              .join(", ")}
          </AppText>
        )}
        {notes && <AppText>{notes}</AppText>}
        {(visit.isFarAway || visit.isLocationMissing) && (
          <Message
            kind="info"
            icon="locationOn"
            title={
              visit.isFarAway
                ? "A photo was taken far from the pin"
                : "A photo has no location"
            }
            message="The Officer who decides about the report sees this."
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
