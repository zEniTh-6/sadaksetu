import { colors, radius, sizes } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { formatDateTime } from "../lib/dates";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  // When the data on the screen was loaded.
  savedAt?: string;
  onRetry?: () => void;
}

export function OfflineBanner({ savedAt, onRetry }: Props) {
  const message = savedAt
    ? `No signal. Last updated ${formatDateTime(savedAt)}`
    : "No signal. Showing saved data.";
  return (
    <Pressable
      style={styles.banner}
      onPress={onRetry}
      accessibilityRole="button"
      accessibilityLabel={`${message} Retry`}
      accessibilityLiveRegion="polite"
    >
      <Icon name="cloudOff" size={20} color="textOnGold" />
      <View style={styles.message}>
        <AppText variant="bodyLarge" color="textOnGold">
          {message}
        </AppText>
      </View>
      <View style={styles.retry}>
        <AppText variant="labelStrong" color="textOnGold">
          Retry
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: sizes.touchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 15,
    backgroundColor: colors.goldPale,
    borderWidth: 1,
    borderColor: colors.goldPaleBorder,
    borderRadius: radius.lg,
  },
  message: { flex: 1 },
  retry: {
    height: 24,
    justifyContent: "center",
    paddingHorizontal: 10,
    backgroundColor: colors.goldButton,
    borderRadius: radius.sm,
  },
});
