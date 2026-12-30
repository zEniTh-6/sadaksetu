import { colors, radius, sizes, spacing } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  label: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
  error?: string;
}

export function Checkbox({ label, isChecked, onChange, error }: Props) {
  return (
    <View>
      <Pressable
        style={styles.row}
        onPress={() => onChange(!isChecked)}
        accessibilityRole="checkbox"
        accessibilityLabel={label}
        accessibilityState={{ checked: isChecked }}
      >
        <View
          style={[
            styles.box,
            isChecked && styles.checked,
            error !== undefined && styles.invalid,
          ]}
        >
          {isChecked && <Icon name="check" color="gold" />}
        </View>
        <AppText variant="bodyLarge">{label}</AppText>
      </Pressable>
      {error && (
        <AppText variant="meta" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: sizes.touchTarget,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  box: {
    width: 24,
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.sage,
    borderRadius: radius.sm,
  },
  checked: { backgroundColor: colors.primary, borderColor: colors.primary },
  invalid: { borderColor: colors.danger },
});
