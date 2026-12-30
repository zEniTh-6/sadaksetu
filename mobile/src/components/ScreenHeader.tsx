import { colors, sizes, spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  title: string;
  note?: string;
}

export function ScreenHeader({ title, note }: Props) {
  const router = useRouter();
  return (
    <View style={styles.header}>
      <Pressable
        style={styles.back}
        onPress={() =>
          router.canGoBack() ? router.back() : router.replace("/")
        }
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Icon name="arrowBack" size={24} />
      </Pressable>
      <View style={styles.titles}>
        <AppText variant="title" color="textDark" accessibilityRole="header">
          {title}
        </AppText>
        {note && (
          <AppText variant="caption" color="textGreen">
            {note}
          </AppText>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    paddingRight: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  back: {
    width: 56,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  titles: { flex: 1 },
});
