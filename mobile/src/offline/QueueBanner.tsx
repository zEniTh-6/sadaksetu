import { colors, radius, sizes, spacing } from "@sadaksetu/tokens";
import { usePathname, useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "../components/AppText";
import { Icon } from "../components/Icon";
import { queueText } from "./queueText";
import { useQueue } from "./queue";

export function QueueBanner() {
  const router = useRouter();
  const path = usePathname();
  const text = queueText(useQueue());
  if (!text || path === "/waiting") {
    return null;
  }
  return (
    <Pressable
      style={styles.banner}
      onPress={() => router.push("/waiting")}
      accessibilityRole="button"
      accessibilityLiveRegion="polite"
    >
      <Icon name="schedule" size={20} color="textOnGold" />
      <View style={styles.text}>
        <AppText variant="labelStrong" color="textOnGold">
          {text}
        </AppText>
      </View>
      <AppText variant="label" color="textOnGold">
        See
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    minHeight: sizes.touchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
    marginHorizontal: spacing.md,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.goldPale,
    borderWidth: 1,
    borderColor: colors.goldPaleBorder,
    borderRadius: radius.lg,
  },
  text: { flex: 1 },
});
