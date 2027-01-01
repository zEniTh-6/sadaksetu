import {
  checkedAgainPill,
  closurePills,
  colors,
  radius,
  statusPills,
} from "@sadaksetu/tokens";
import type { ClosureType, IssueStatus } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  status: IssueStatus;
  closure?: ClosureType;
  // Somebody said that the repair is not fixed.
  isBeingChecked?: boolean;
}

export function StatusPill({ status, closure, isBeingChecked }: Props) {
  const { label, background, border, text, icon } = closure
    ? closurePills[closure]
    : isBeingChecked
      ? checkedAgainPill
      : statusPills[status];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: colors[background], borderColor: colors[border] },
      ]}
    >
      {icon && <Icon name={icon} size={14} color={text} />}
      <AppText variant="pill" color={text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    height: 30,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: radius.full,
  },
});
