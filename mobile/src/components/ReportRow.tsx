import { spacing } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import type { IssueSummary } from "../api/issues";
import { formatDay } from "../lib/dates";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";
import { StatusPill } from "./StatusPill";

interface Props {
  report: IssueSummary;
  onPress: () => void;
}

export function ReportRow({ report, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Report ${report.reference}, ${report.description}`}
    >
      <Card>
        <View style={styles.row}>
          <IssueImage
            path={report.thumbnailUrl}
            description=""
            width={88}
            height={88}
          />
          <View style={styles.texts}>
            <StatusPill
              status={report.status}
              closure={report.closure?.type}
              isBeingChecked={report.isBeingChecked}
            />
            <AppText variant="labelStrong" numberOfLines={2}>
              {report.description}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {report.reference}
            </AppText>
            <AppText variant="meta" color="textMuted">
              {`Last update: ${formatDay(report.lastUpdateAt)}`}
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
