import { colors, radius, sizes } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  hasUnread?: boolean;
  onLanguage?: () => void;
  onNotifications?: () => void;
  onProfile?: () => void;
}

export function Header({
  hasUnread = false,
  onLanguage,
  onNotifications,
  onProfile,
}: Props) {
  return (
    <View style={styles.header}>
      <View style={styles.logo}>
        <Icon name="accountBalance" size={20} color="gold" />
      </View>
      <View style={styles.name}>
        <AppText variant="wordmark" color="textDark" numberOfLines={1}>
          SadakSetu
        </AppText>
        <AppText variant="caption" color="textGreen" numberOfLines={1}>
          SMKC • सांगली
        </AppText>
      </View>
      {onLanguage && (
        <Pressable
          style={styles.target}
          onPress={onLanguage}
          accessibilityRole="button"
          accessibilityLabel="Change language"
        >
          <View style={[styles.outlined, styles.language]}>
            <AppText variant="captionStrong" color="textGreen">
              EN / मराठी
            </AppText>
          </View>
        </Pressable>
      )}
      {onNotifications && (
        <Pressable
          style={[styles.target, styles.bellTarget]}
          onPress={onNotifications}
          accessibilityRole="button"
          accessibilityLabel={
            hasUnread ? "Notifications, some unread" : "Notifications"
          }
        >
          <View style={[styles.outlined, styles.bell]}>
            <Icon name="notifications" size={20} />
            {hasUnread && <View style={styles.dot} />}
          </View>
        </Pressable>
      )}
      {onProfile && (
        <Pressable
          style={[styles.target, styles.profileTarget]}
          onPress={onProfile}
          accessibilityRole="button"
          accessibilityLabel="Profile"
        >
          <View style={styles.profile}>
            <Icon name="person" size={16} color="gold" />
          </View>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 64,
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: 16,
    backgroundColor: colors.page,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
  name: { flex: 1, paddingLeft: 8, marginTop: 4 },
  target: { height: sizes.touchTarget, justifyContent: "center" },
  bellTarget: { width: sizes.touchTarget, alignItems: "center" },
  // The visible circle keeps its place next to the bell. The rest of the touch
  // area reaches towards the edge of the screen.
  profileTarget: { width: 50, paddingLeft: 2 },
  outlined: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
  },
  language: {
    height: 32,
    paddingHorizontal: 9,
    justifyContent: "center",
    marginRight: 2,
  },
  bell: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 8,
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.danger,
  },
  profile: {
    width: 32,
    height: 32,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primary,
  },
});
