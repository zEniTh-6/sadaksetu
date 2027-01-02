import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../../api/client";
import {
  getMyRecord,
  type ApprovedJob,
  type TrackRecord,
} from "../../api/trackRecord";
import {
  AppText,
  Card,
  EmptyState,
  Message,
  OfflineBanner,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../../components";
import { OUTCOMES, recordLines, returnText } from "../../jobs/trackRecord";
import { formatDate, formatDateTime } from "../../lib/dates";
import { loadOrSaved } from "../../lib/savedCopy";
import { useLoad } from "../../lib/useLoad";

const loadRecord = () => loadOrSaved("track-record", getMyRecord);

export default function TrackRecordScreen() {
  const { data: loaded, error, isLoading, reload } = useLoad(loadRecord);
  const record = loaded?.data;
  return (
    <Screen
      header={
        <ScreenHeader title="My track record" note="For information only" />
      }
      isRefreshing={isLoading && record !== undefined}
      onRefresh={reload}
    >
      <View style={styles.content}>
        {loaded?.savedAt && (
          <OfflineBanner savedAt={loaded.savedAt} onRetry={reload} />
        )}
        {record ? (
          <Details record={record} />
        ) : error !== undefined ? (
          <EmptyState
            kind="error"
            title="Your track record could not be loaded"
            message={messageOf(error)}
            actionLabel="Try again"
            onAction={reload}
          />
        ) : (
          <EmptyState kind="loading" title="Loading" />
        )}
      </View>
    </Screen>
  );
}

function Details({ record }: { record: TrackRecord }) {
  const { months, minCases, recurrenceDays } = record;
  return (
    <>
      <AppText>
        {`SMKC staff see these figures when they choose a contractor. Other contractors and citizens do not. They cover repairs approved in the last ${months} months. A repair counts as held after ${recurrenceDays} days, and a figure needs at least ${minCases} cases.`}
      </AppText>
      <Card>
        <View style={styles.section}>
          {recordLines(record.figures).map(({ label, value, notes }) => (
            <View key={label}>
              <AppText variant="meta" color="textMuted">
                {label}
              </AppText>
              <AppText variant="labelStrong" color="textDark">
                {value}
              </AppText>
              {notes.map((note) => (
                <AppText key={note}>{note}</AppText>
              ))}
            </View>
          ))}
        </View>
      </Card>
      <Message
        kind="info"
        title="Is a figure wrong?"
        message="Contact SMKC and give the report number. An Admin can correct the cause of a repair that came back."
      />
      {record.approved.length > 0 && <SectionTitle title="Approved repairs" />}
      {record.approved.map((job) => (
        <ApprovedCard key={`${job.reference}-${job.approvedAt}`} job={job} />
      ))}
      {record.open.length > 0 && <SectionTitle title="Open jobs" />}
      {record.open.map(({ reference, deadline, isOverdue }) => (
        <Card key={reference}>
          <AppText variant="labelStrong" color="textDark">
            {reference}
          </AppText>
          <AppText>
            {`Deadline ${formatDate(deadline)}${isOverdue ? ", overdue" : ""}`}
          </AppText>
        </Card>
      ))}
      {record.takenAwayLate.length > 0 && (
        <SectionTitle
          title="Taken away late"
          note="Given to someone else after the deadline had passed"
        />
      )}
      {record.takenAwayLate.map(({ reference, deadline, endedAt, reason }) => (
        <Card key={`${reference}-${endedAt}`}>
          <AppText variant="labelStrong" color="textDark">
            {reference}
          </AppText>
          <AppText>{`Deadline ${formatDate(deadline)}`}</AppText>
          <AppText>{`Taken away ${formatDateTime(endedAt)}`}</AppText>
          <AppText>{reason}</AppText>
        </Card>
      ))}
    </>
  );
}

function ApprovedCard({ job }: { job: ApprovedJob }) {
  const timing = job.isOnTime ? "On time" : "Late";
  return (
    <Card>
      <AppText variant="labelStrong" color="textDark">
        {job.reference}
      </AppText>
      <AppText>{`Approved ${formatDateTime(job.approvedAt)}`}</AppText>
      <AppText>
        {`Deadline ${formatDate(job.deadline)}${job.isExtended ? ", after an extension" : ""}. ${timing}.`}
      </AppText>
      {job.rejections.map(({ at, isPartlyRepaired, reason }) => (
        <AppText key={at}>
          {`Sent back, ${isPartlyRepaired ? "partly repaired" : "not repaired"}: ${reason}`}
        </AppText>
      ))}
      <AppText>{OUTCOMES[job.outcome]}</AppText>
      {job.returns.map((entry, index) => (
        <AppText key={index}>{returnText(entry)}</AppText>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  section: { gap: spacing.sm },
});
