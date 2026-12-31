import { colors, radius, spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { formatDateTime } from "../lib/dates";
import type { TimelineStep } from "../report/timeline";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";

export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <View>
      {steps.map((step, index) => (
        <Step key={index} step={step} isLast={index === steps.length - 1} />
      ))}
    </View>
  );
}

function Step({ step, isLast }: { step: TimelineStep; isLast: boolean }) {
  const { title, state, at, text, photos } = step;
  const isUpcoming = state === "upcoming";
  return (
    <View style={styles.step}>
      <View style={styles.track}>
        <View
          style={[
            styles.dot,
            isUpcoming && styles.upcomingDot,
            state === "current" && styles.currentDot,
          ]}
        >
          {!isUpcoming && (
            <Icon
              name={state === "closed" ? "close" : "check"}
              size={14}
              color={state === "current" ? "textOnGold" : "onPrimary"}
            />
          )}
        </View>
        {!isLast && <View style={styles.line} />}
      </View>
      <View style={[styles.texts, !isLast && styles.space]}>
        <AppText
          variant="labelStrong"
          color={isUpcoming ? "textMuted" : "textDark"}
        >
          {isUpcoming ? `${title} (not yet)` : title}
        </AppText>
        {at && (
          <AppText variant="meta" color="textMuted">
            {formatDateTime(at)}
          </AppText>
        )}
        {text && (
          <AppText color={isUpcoming ? "textMuted" : "text"}>{text}</AppText>
        )}
        {photos?.map(({ path, description }) => (
          <IssueImage
            key={path}
            path={path}
            description={description}
            height={140}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: spacing.sm },
  track: { alignItems: "center" },
  dot: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.full,
  },
  currentDot: { backgroundColor: colors.gold, borderColor: colors.gold },
  upcomingDot: { backgroundColor: colors.surface, borderColor: colors.dot },
  line: { flex: 1, width: 2, backgroundColor: colors.greenSoft },
  texts: { flex: 1, gap: 2, paddingTop: 3 },
  space: { paddingBottom: spacing.md },
});
