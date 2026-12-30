import { colors, radius, spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  step: number;
  of: number;
  title: string;
}

export function StepProgress({ step, of, title }: Props) {
  return (
    <View style={styles.wrapper}>
      <View style={styles.texts}>
        <View style={styles.pill}>
          <AppText variant="pill" color="onPrimary">
            {`Step ${step} of ${of}`}
          </AppText>
        </View>
        <AppText variant="label" color="textMuted">
          {title}
        </AppText>
      </View>
      <View style={styles.bars}>
        {Array.from({ length: of }, (_, index) => (
          <View key={index} style={[styles.bar, index < step && styles.done]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xs },
  texts: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
  pill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: colors.primary,
    borderRadius: radius.full,
  },
  bars: { flexDirection: "row", gap: spacing.xxs },
  bar: {
    flex: 1,
    height: 4,
    backgroundColor: colors.greenSoft,
    borderRadius: radius.full,
  },
  done: { backgroundColor: colors.primary },
});
