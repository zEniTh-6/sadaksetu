import { colors, radius, spacing } from "@sadaksetu/tokens";
import type { ClosureType, IconName, IssueStatus } from "@sadaksetu/tokens";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Card } from "./Card";
import { Icon } from "./Icon";
import { StatusPill } from "./StatusPill";

interface Props {
  icon: IconName;
  title: string;
  text?: string;
  age: string;
  isUnread: boolean;
  // The status is for citizens, who follow their reports by it.
  issue?: {
    reference: string;
    status?: IssueStatus;
    closure?: ClosureType;
  };
  opens: boolean;
  onPress: () => void;
}

export function InboxRow({
  icon,
  title,
  text,
  age,
  isUnread,
  issue,
  opens,
  onPress,
}: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[isUnread && "Unread", title, text, age]
        .filter(Boolean)
        .join(", ")}
    >
      <Card>
        <View style={styles.row}>
          <View style={styles.icon}>
            <Icon name={icon} size={20} color="textDark" />
            {isUnread && <View style={styles.dot} />}
          </View>
          <View style={styles.texts}>
            <AppText variant="meta" color="textMuted">
              {issue ? `${issue.reference}, ${age}` : age}
            </AppText>
            <AppText
              variant={isUnread ? "labelStrong" : "label"}
              color="textDark"
            >
              {title}
            </AppText>
            {text && <AppText>{text}</AppText>}
            {issue?.status && (
              <StatusPill status={issue.status} closure={issue.closure} />
            )}
          </View>
          {opens && <Icon name="chevronRight" size={20} color="textGreen" />}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  icon: {
    width: 40,
    height: 40,
    alignSelf: "flex-start",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.greenSoft,
    borderRadius: radius.full,
  },
  dot: {
    position: "absolute",
    top: 0,
    right: 0,
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.danger,
  },
  texts: { flex: 1, gap: spacing.xxs },
});
