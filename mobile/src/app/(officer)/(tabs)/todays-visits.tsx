import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findVisits } from "../../../api/visits";
import {
  EmptyState,
  Header,
  JobRow,
  Message,
  Screen,
  SectionTitle,
} from "../../../components";
import { useLoad } from "../../../lib/useLoad";
import { VISIT_STATES } from "../../../visits/visit";

export default function TodaysVisitsScreen() {
  const router = useRouter();
  const { data, error, isLoading, reload } = useLoad(findVisits);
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
        {data?.map((visit) => (
          <JobRow
            key={visit.id}
            job={visit}
            state={VISIT_STATES[visit.ownVisit]}
            onPress={() => router.push(`/visits/${visit.id}`)}
          />
        ))}
        {data?.length === 0 && (
          <EmptyState
            title="No repairs to check"
            message="Repairs appear here when a contractor has submitted photos."
          />
        )}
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

const styles = StyleSheet.create({
  content: { gap: spacing.sm, paddingHorizontal: spacing.md },
});
