import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import type { RecheckToMake } from "../../../api/rechecks";
import type { SiteCheckToMake } from "../../../api/siteChecks";
import type { VisitToMake } from "../../../api/visits";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  Header,
  JobRow,
  Message,
  OfflineBanner,
  Screen,
  SectionTitle,
} from "../../../components";
import { formatDateTime } from "../../../lib/dates";
import { loadOrSaved } from "../../../lib/savedCopy";
import { useLoad } from "../../../lib/useLoad";
import { loadVisits } from "../../../offline/refresh";
import { isToVisit, visitState } from "../../../visits/visit";

const loadList = () => loadOrSaved("visit-lists", loadVisits);

export default function TodaysVisitsScreen() {
  const { data: loaded, error, isLoading, reload } = useLoad(loadList);
  const data = loaded?.data;
  const toVisit = data?.visits.filter(isToVisit);
  const visited = data?.visits.filter((visit) => !isToVisit(visit));
  return (
    <Screen
      header={<Header />}
      isRefreshing={isLoading && data !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        <SectionTitle
          title="Today's visits"
          note="Repairs to check, highest priority first"
        />
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && data && (
          <Message
            title="The list could not be updated"
            message={messageOf(error)}
          />
        )}
        {toVisit?.map((visit) => (
          <Row key={visit.id} visit={visit} />
        ))}
        {toVisit?.length === 0 && (
          <EmptyState
            title="No repairs to check"
            message="Repairs appear here when a contractor has submitted photos."
          />
        )}
        {data && data.siteChecks.length > 0 && (
          <SectionTitle
            title="Reports to check"
            note="Before an Officer decides about them, longest wait first"
          />
        )}
        {data?.siteChecks.map((check) => (
          <SiteCheckCard key={check.siteCheckId} check={check} />
        ))}
        {data && data.rechecks.length > 0 && (
          <SectionTitle
            title="Disputed repairs"
            note="A citizen says these are not fixed, longest wait first"
          />
        )}
        {data?.rechecks.map((recheck) => (
          <RecheckCard key={recheck.reinspectionId} recheck={recheck} />
        ))}
        {visited && visited.length > 0 && (
          <SectionTitle
            title="Waiting for the Admin"
            note="An Officer has checked these"
          />
        )}
        {visited?.map((visit) => (
          <Row key={visit.id} visit={visit} />
        ))}
        {!data && isLoading && (
          <EmptyState kind="loading" title="Loading the visits" />
        )}
        {!data && !isLoading && (
          <EmptyState
            kind="error"
            title="The visits could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Row({ visit }: { visit: VisitToMake }) {
  const router = useRouter();
  return (
    <JobRow
      job={visit}
      state={
        visit.revisitReason
          ? `${visitState(visit)}. The Admin asks: ${visit.revisitReason}`
          : visitState(visit)
      }
      needsAttention={visit.revisitReason !== null}
      onPress={() => router.push(`/visits/${visit.id}`)}
    />
  );
}

function SiteCheckCard({ check }: { check: SiteCheckToMake }) {
  const router = useRouter();
  return (
    <Card>
      <View style={styles.recheck}>
        <AppText variant="labelStrong" color="textDark">
          {check.reference}
        </AppText>
        <AppText numberOfLines={2}>{check.description}</AppText>
        <AppText>{check.reason}</AppText>
        <AppText variant="meta" color="textMuted">
          {check.hasOwnVisit
            ? "Save what you found"
            : `Waiting since ${formatDateTime(check.requestedAt)}`}
        </AppText>
        <Button
          kind="secondary"
          icon="pinDrop"
          label={`Open ${check.reference}`}
          onPress={() => router.push(`/site-checks/${check.siteCheckId}`)}
        />
      </View>
    </Card>
  );
}

function RecheckCard({ recheck }: { recheck: RecheckToMake }) {
  const router = useRouter();
  return (
    <Card>
      <View style={styles.recheck}>
        <AppText variant="labelStrong" color="textDark">
          {recheck.reference}
        </AppText>
        <AppText numberOfLines={2}>{recheck.description}</AppText>
        <AppText>{`The Admin asks: ${recheck.reason}`}</AppText>
        <AppText variant="meta" color="textMuted">
          {`Waiting since ${formatDateTime(recheck.waitingSince)}`}
        </AppText>
        <Button
          kind="secondary"
          icon="pinDrop"
          label={`Open ${recheck.reference}`}
          onPress={() => router.push(`/rechecks/${recheck.reinspectionId}`)}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.sm, paddingHorizontal: spacing.md },
  recheck: { gap: spacing.xs },
});
