import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findMyIssues } from "../../../api/issues";
import {
  EmptyState,
  Message,
  OfflineBanner,
  ReportRow,
  Screen,
  ScreenHeader,
} from "../../../components";
import { loadOrSaved } from "../../../lib/savedCopy";
import { useLoad } from "../../../lib/useLoad";

const loadMyIssues = () => loadOrSaved("mine", findMyIssues);

export default function MyReportsScreen() {
  const router = useRouter();
  const { data, error, isLoading, reload } = useLoad(loadMyIssues);
  const reports = data?.data;
  return (
    <Screen
      header={<ScreenHeader title="My reports" note="Newest first" />}
      isRefreshing={isLoading && data !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {error !== undefined && data && (
          <Message
            title="The list could not be updated"
            message={messageOf(error)}
          />
        )}
        {data?.savedAt && (
          <OfflineBanner
            queuedReports={0}
            savedAt={data.savedAt}
            onRetry={reload}
          />
        )}
        {reports?.map((report) => (
          <ReportRow
            key={report.id}
            report={report}
            onPress={() => router.push(`/my-reports/${report.id}`)}
          />
        ))}
        {reports?.length === 0 && (
          <EmptyState
            title="No reports yet"
            message="Reports that you send appear here, with everything that happens to them."
            actionLabel="Report a road defect"
            onAction={() => router.push("/report")}
          />
        )}
        {!data && isLoading && (
          <EmptyState kind="loading" title="Loading your reports" />
        )}
        {!data && !isLoading && (
          <EmptyState
            kind="error"
            title="Your reports could not be loaded"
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
