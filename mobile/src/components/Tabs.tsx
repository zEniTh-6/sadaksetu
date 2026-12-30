import { colors, radius, sizes, spacing } from "@sadaksetu/tokens";
import type { IconName } from "@sadaksetu/tokens";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

export interface Tab<Key extends string> {
  key: Key;
  label: string;
  icon?: IconName;
}

interface Props<Key extends string> {
  tabs: Tab<Key>[];
  selected: Key;
  onSelect: (key: Key) => void;
}

export function Tabs<Key extends string>({
  tabs,
  selected,
  onSelect,
}: Props<Key>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.row}
      contentContainerStyle={styles.content}
      accessibilityRole="tablist"
    >
      {tabs.map(({ key, label, icon }) => {
        const active = key === selected;
        return (
          <Pressable
            key={key}
            style={styles.target}
            onPress={() => onSelect(key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <View style={[styles.tab, active && styles.active]}>
              {icon && (
                <Icon
                  name={icon}
                  size={14}
                  color={active ? "gold" : "textGreen"}
                />
              )}
              <AppText
                variant={active ? "labelStrong" : "label"}
                color={active ? "onPrimary" : "text"}
              >
                {label}
              </AppText>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexGrow: 0, height: sizes.touchTarget },
  content: { gap: spacing.xs, paddingHorizontal: spacing.md },
  target: {
    height: sizes.touchTarget,
    minWidth: sizes.touchTarget,
    justifyContent: "center",
  },
  tab: {
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    paddingHorizontal: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
  },
  active: {
    height: 28,
    paddingHorizontal: 13,
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
});
