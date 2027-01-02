import { spacing } from "@sadaksetu/tokens";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import type { VisitToMake } from "../../../api/visits";
import {
  AppText,
  EmptyState,
  Header,
  JobRow,
  Message,
  OfflineBanner,
  Screen,
  SectionTitle,
} from "../../../components";
import { refreshWhileInUse } from "../../../inbox/refreshWhileInUse";
import { loadOrSaved } from "../../../lib/savedCopy";
import { useLoad } from "../../../lib/useLoad";
import { useQueue } from "../../../offline/queue";
import { loadVisits } from "../../../offline/refresh";
import { DailyRoute } from "../../../visits/DailyRoute";
import { readStops, withQueuedWork } from "../../../visits/route";
import { RouteStop } from "../../../visits/RouteStop";
import { isToVisit, visitState } from "../../../visits/visit";

const loadList = () => loadOrSaved("daily-visits", loadVisits);

export default function TodaysVisitsScreen() {
  const { data: loaded, error, isLoading, reload } = useLoad(loadList);
  const [isPulled, setPulled] = useState(false);
  useFocusEffect(useCallback(() => refreshWhileInUse(reload), [reload]));
  const data = loaded?.data;
  const items = useQueue();
  const stops = useMemo(
    () => data && withQueuedWork(readStops(data), items),
    [data, items],
  );
  const visited = data?.visits.filter((visit) => !isToVisit(visit));

  async function pull() {
    setPulled(true);
    await reload();
    setPulled(false);
  }

  return (
    <Screen
      header={<Header />}
      isRefreshing={isPulled}
      onRefresh={() => void pull()}
    >
      <View style={styles.content}>
        <SectionTitle
          title="Today's visits"
          note="Repairs and reports to check on site"
        />
        {loaded?.savedAt && (
          <>
            <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
            <AppText variant="meta" color="textMuted">
              Another Officer may have started or finished a visit since then.
            </AppText>
          </>
        )}
        {error !== undefined && data && (
          <Message
            title="The list could not be updated"
            message={messageOf(error)}
          />
        )}
        {data && stops && <DailyRoute stops={stops.open} limits={data.route} />}
        {stops && stops.finished.length > 0 && (
          <SectionTitle
            title="Finished, not sent yet"
            note="Saved on this phone until there is a connection"
          />
        )}
        {stops?.finished.map((stop) => (
          <RouteStop key={stop.key} stop={stop} />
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

const styles = StyleSheet.create({
  content: { gap: spacing.sm, paddingHorizontal: spacing.md },
});
