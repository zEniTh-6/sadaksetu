import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findVisits, type VisitToMake } from "../../../api/visits";
import {
  EmptyState,
  Header,
  JobRow,
  Message,
  Screen,
  SectionTitle,
} from "../../../components";
import { useLoad } from "../../../lib/useLoad";
import { isToVisit, visitState } from "../../../visits/visit";

export default function TodaysVisitsScreen() {
  const { data, error, isLoading, reload } = useLoad(findVisits);
  const toVisit = data?.filter(isToVisit);
  const visited = data?.filter((visit) => !isToVisit(visit));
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
