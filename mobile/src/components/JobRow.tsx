import { spacing } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import type { Job } from "../api/jobs";
import { dueText, lastRejection, stageOf } from "../jobs/job";
import { formatDate } from "../lib/dates";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";
import { PriorityPill } from "./PriorityPill";

const STAGES = {
  toStart: "Work not started",
  inProgress: "Work in progress",
  waiting: "SMKC is checking the repair",
};

interface Props {
  job: Job;
  onPress: () => void;
}

export function JobRow({ job, onPress }: Props) {
  const due = dueText(job);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Job ${job.reference}, ${job.description}, ${due}`}
    >
      <Card>
        <View style={styles.row}>
          <IssueImage
            path={job.thumbnailUrl}
            description=""
            width={88}
            height={88}
          />
          <View style={styles.texts}>
            <PriorityPill priority={job.priority} name={job.priorityName} />
            <AppText
              variant="labelStrong"
              color={job.isOverdue && !job.isPaused ? "danger" : "textDark"}
            >
              {due}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {formatDate(job.deadline)}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {job.reference}
            </AppText>
            <AppText numberOfLines={2}>{job.description}</AppText>
            {lastRejection(job) ? (
              <AppText variant="meta" color="danger">
                Repair not accepted, send new photos
              </AppText>
            ) : (
              <AppText variant="meta" color="textMuted">
                {STAGES[stageOf(job)]}
              </AppText>
            )}
          </View>
          <Icon name="chevronRight" size={20} color="textGreen" />
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  texts: { flex: 1, gap: spacing.xxs },
});
