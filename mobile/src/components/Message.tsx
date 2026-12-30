import { colors, radius, spacing } from "@sadaksetu/tokens";
import type { ColorName, IconName } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { Icon } from "./Icon";

type Kind = "error" | "info";

const KINDS: Record<
  Kind,
  { background: ColorName; border: ColorName; text: ColorName; icon: IconName }
> = {
  error: {
    background: "dangerPale",
    border: "dangerBorder",
    text: "danger",
    icon: "error",
  },
  info: {
    background: "greenPale",
    border: "greenPaleBorder",
    text: "textDark",
    icon: "error",
  },
};

interface Props {
  kind?: Kind;
  icon?: IconName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function Message({
  kind = "error",
  icon,
  title,
  message,
  actionLabel,
  onAction,
}: Props) {
  const look = KINDS[kind];
  return (
    <View
      style={[
        styles.box,
        {
          backgroundColor: colors[look.background],
          borderColor: colors[look.border],
        },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Icon name={icon ?? look.icon} size={20} color={look.text} />
      <View style={styles.texts}>
        <AppText variant="labelStrong" color={look.text}>
          {title}
        </AppText>
        {message && <AppText>{message}</AppText>}
        {actionLabel && (
          <Button label={actionLabel} kind="secondary" onPress={onAction} />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    gap: spacing.xs,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  texts: { flex: 1, gap: spacing.xxs },
});
