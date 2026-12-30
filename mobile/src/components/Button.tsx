import { colors, radius, sizes, spacing } from "@sadaksetu/tokens";
import type { ColorName, IconName } from "@sadaksetu/tokens";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

type Kind = "primary" | "secondary" | "positive" | "danger";

const KINDS: Record<
  Kind,
  { background: ColorName; border: ColorName; text: ColorName; icon: ColorName }
> = {
  primary: {
    background: "primary",
    border: "primaryBorder",
    text: "onPrimary",
    icon: "gold",
  },
  secondary: {
    background: "surfaceSoft",
    border: "border",
    text: "text",
    icon: "textGreen",
  },
  positive: {
    background: "greenSoft",
    border: "greenSoftBorder",
    text: "textDark",
    icon: "textDark",
  },
  danger: {
    background: "dangerPale",
    border: "dangerBorder",
    text: "danger",
    icon: "danger",
  },
};

interface Props {
  label: string;
  onPress?: () => void;
  kind?: Kind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  label,
  onPress,
  kind = "primary",
  icon,
  disabled = false,
  loading = false,
  style,
}: Props) {
  const look = KINDS[kind];
  const inactive = disabled || loading;
  return (
    <Pressable
      style={[styles.target, style]}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
    >
      {({ pressed }) => (
        <View
          style={[
            styles.button,
            {
              backgroundColor: colors[look.background],
              borderColor: colors[look.border],
            },
            (pressed || inactive) && styles.faded,
          ]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={colors[look.icon]} />
          ) : (
            icon && <Icon name={icon} color={look.icon} />
          )}
          <AppText
            variant={kind === "secondary" ? "label" : "labelStrong"}
            color={look.text}
          >
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: sizes.touchTarget, justifyContent: "center" },
  button: {
    minHeight: sizes.buttonHeight,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderRadius: radius.lg,
  },
  faded: { opacity: 0.6 },
});
