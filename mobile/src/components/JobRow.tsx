import { spacing } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import type { Job } from "../api/jobs";
import { dueText } from "../jobs/job";
import { formatDate } from "../lib/dates";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";
import { PriorityPill } from "./PriorityPill";

interface Props {
  job: Pick<
    Job,
    | "reference"
    | "description"
    | "thumbnailUrl"
    | "priority"
    | "priorityName"
    | "deadline"
    | "remainingDays"
    | "isPaused"
    | "isOverdue"
  >;
  state: string;
  needsAttention?: boolean;
  onPress: () => void;
}

export function JobRow({ job, state, needsAttention = false, onPress }: Props) {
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
            <AppText
              variant="meta"
              color={needsAttention ? "danger" : "textMuted"}
            >
              {state}
            </AppText>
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
