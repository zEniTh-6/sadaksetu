import { colors, radius, spacing } from "@sadaksetu/tokens";
import type { IconName } from "@sadaksetu/tokens";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Illustration } from "./Illustration";

interface Props {
  // "empty" is good news or nothing yet, so only this one has the trees.
  kind?: "empty" | "error" | "loading";
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  kind = "empty",
  title,
  message,
  icon = "park",
  actionLabel,
  onAction,
}: Props) {
  const isError = kind === "error";
  return (
    <View style={styles.wrapper}>
      <View
        style={[styles.panel, isError && styles.errorPanel]}
        accessibilityLiveRegion="polite"
      >
        <View style={styles.circle}>
          {kind === "loading" ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Icon
              name={isError ? "error" : icon}
              size={20}
              color={isError ? "danger" : "textDark"}
            />
          )}
        </View>
        <AppText variant="title" color="textDark" align="center">
          {title}
        </AppText>
        {message && (
          <AppText variant="meta" color="textMuted" align="center">
            {message}
          </AppText>
        )}
        {actionLabel && <Button label={actionLabel} onPress={onAction} />}
      </View>
      {kind === "empty" && <Illustration />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xxs },
  panel: {
    alignItems: "center",
    gap: spacing.xs,
    padding: spacing.md,
    backgroundColor: colors.greenPale,
    borderWidth: 1,
    borderColor: colors.greenPaleBorder,
    borderRadius: radius.xl,
  },
  errorPanel: {
    backgroundColor: colors.dangerPale,
    borderColor: colors.dangerBorder,
  },
  circle: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.greenPaleBorder,
    borderRadius: radius.full,
  },
});
