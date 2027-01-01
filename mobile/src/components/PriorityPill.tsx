import { colors, priorityPills, radius } from "@sadaksetu/tokens";
import type { Priority } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";

interface Props {
  priority: Priority;
  // The name comes from the API, because SMKC can change it.
  name: string;
}

export function PriorityPill({ priority, name }: Props) {
  const { background, border, text, icon } = priorityPills[priority];
  return (
    <View
      style={[
        styles.pill,
        { backgroundColor: colors[background], borderColor: colors[border] },
      ]}
    >
      {icon && <Icon name={icon} size={14} color={text} />}
      <AppText variant="pill" color={text}>
        {`${name} priority`}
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
