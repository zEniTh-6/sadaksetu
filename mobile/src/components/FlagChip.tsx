import { colors, flags, flagTones, radius } from "@sadaksetu/tokens";
import type { FlagType } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

// For Officer screens only. Citizens and contractors never see flags.
export function FlagChip({ flag }: { flag: FlagType }) {
  const { label, tone } = flags[flag];
  const { background, border, text, icon } = flagTones[tone];
  return (
    <View
      style={[
        styles.chip,
        { backgroundColor: colors[background], borderColor: colors[border] },
      ]}
    >
      <Icon name={icon} size={14} color={text} />
      <AppText variant="pill" color={text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    height: 24,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    borderWidth: 1,
    borderRadius: radius.sm,
  },
});
