import { spacing } from "@sadaksetu/tokens";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../../api/client";
import { findIssue, type Issue } from "../../../api/issues";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IssueImage,
  Message,
  OfflineBanner,
  Screen,
  ScreenHeader,
  SectionTitle,
  StatusPill,
  Timeline,
} from "../../../components";
import { formatDateTime } from "../../../lib/dates";
import { loadOrSaved } from "../../../lib/savedCopy";
import { useLoad } from "../../../lib/useLoad";
import { AddedDetails } from "../../../report/AddedDetails";
import { PhotoDoubt } from "../../../report/PhotoDoubt";
import { buildTimeline, closureText } from "../../../report/timeline";
import { WithdrawReport } from "../../../report/WithdrawReport";
import { VoiceNote } from "../../../report/VoiceNote";

export default function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useCallback(
    () => loadOrSaved(`own-report-${id}`, () => findIssue(id)),
    [id],
  );
  const { data: loaded, error, isLoading, reload } = useLoad(load);
  const issue = loaded?.data;
  return (
    <Screen
      header={<ScreenHeader title="Report" note={issue?.reference} />}
      isRefreshing={isLoading && issue !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {error !== undefined && issue && (
          <Message
            title="The report could not be updated"
            message={messageOf(error)}
          />
        )}
        {issue && <Details issue={issue} onChange={reload} />}
        {!issue && isLoading && (
          <EmptyState kind="loading" title="Loading the report" />
        )}
        {!issue && !isLoading && (
          <EmptyState
            kind="error"
            title="The report could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        )}
      </View>
    </Screen>
  );
}

function Details({ issue, onChange }: { issue: Issue; onChange: () => void }) {
  const router = useRouter();
  const { closure, supportCount } = issue;
  return (
    <>
      <Card>
        <View style={styles.section}>
          <StatusPill
            status={issue.status}
            closure={closure?.type}
            isBeingChecked={issue.isBeingChecked}
          />
          <IssueImage
            path={issue.photoUrl}
            description="Your photo of the road problem"
            height={220}
          />
          <AppText variant="input">{issue.description}</AppText>
          <VoiceNote voice={issue.voice} reader="CITIZEN" />
          <AppText variant="meta" color="textMuted">
            {`Reported ${formatDateTime(issue.createdAt)}`}
          </AppText>
          {supportCount > 0 && (
            <AppText variant="meta" color="textMuted">
              {supportCount === 1
                ? "1 other person faces this too"
                : `${supportCount} other people face this too`}
            </AppText>
          )}
        </View>
      </Card>
      <PhotoDoubt issue={issue} onKept={onChange} />
      {issue.status === "RESOLVED" && (
        <Button
          size="large"
          label="Is it fixed?"
          onPress={() => router.push(`/feedback/${issue.id}`)}
        />
      )}
      {closure && <Message kind="info" {...closureText(closure)} />}
      <AddedDetails issue={issue} />
      <Card>
        <View style={styles.section}>
          <SectionTitle title="Progress" />
          <Timeline steps={buildTimeline(issue)} />
        </View>
      </Card>
      {issue.status === "REPORTED" && !closure && (
        <WithdrawReport issueId={issue.id} onWithdrawn={onChange} />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
