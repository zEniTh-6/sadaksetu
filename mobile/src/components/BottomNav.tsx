import { colors, radius, shadows, sizes } from "@sadaksetu/tokens";
import type { IconName } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

const MOST_SHOWN = 99;

export interface NavItem<Key extends string> {
  key: Key;
  label: string;
  icon: IconName;
  unread?: number;
  // The round button in the middle. There is at most one.
  isMain?: boolean;
}

interface Props<Key extends string> {
  items: NavItem<Key>[];
  selected: Key;
  onSelect: (key: Key) => void;
}

export function BottomNav<Key extends string>({
  items,
  selected,
  onSelect,
}: Props<Key>) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View
      style={[styles.bar, { paddingBottom: Math.max(bottom, 16) }]}
      accessibilityRole="tablist"
    >
      {items.map(({ key, label, icon, unread = 0, isMain }) => {
        const active = key === selected;
        return (
          <Pressable
            key={key}
            style={[styles.item, active && !isMain && styles.active]}
            onPress={() => onSelect(key)}
            accessibilityRole={isMain ? "button" : "tab"}
            accessibilityLabel={
              unread > 0 ? `${label}, ${unread} unread` : label
            }
            accessibilityState={{ selected: active }}
          >
            {isMain ? (
              <View style={styles.main}>
                <Icon name={icon} size={26} color="gold" />
              </View>
            ) : (
              <>
                <View>
                  <Icon
                    name={icon}
                    size={22}
                    color={active ? "textDark" : "textMuted"}
                  />
                  {unread > 0 && (
                    <View style={styles.badge}>
                      <AppText variant="captionStrong" color="onPrimary">
                        {unread > MOST_SHOWN
                          ? `${MOST_SHOWN}+`
                          : String(unread)}
                      </AppText>
                    </View>
                  )}
                </View>
                <AppText
                  variant={active ? "captionStrong" : "caption"}
                  color={active ? "textDark" : "textMuted"}
                  numberOfLines={1}
                >
                  {label}
                </AppText>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 7,
    paddingHorizontal: 14,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    boxShadow: shadows.card,
  },
  item: {
    width: 56,
    height: sizes.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.lg,
  },
  active: { backgroundColor: colors.greenSoft },
  main: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.page,
    borderRadius: radius.full,
    boxShadow: shadows.floating,
  },
  badge: {
    position: "absolute",
    top: -6,
    left: 12,
    minWidth: 18,
    alignItems: "center",
    paddingHorizontal: 4,
    borderRadius: radius.full,
    backgroundColor: colors.danger,
  },
});
