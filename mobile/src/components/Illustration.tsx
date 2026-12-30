import {
  illustration,
  illustrationSize,
  leavesLeft,
  leavesRight,
  leavesSize,
  radius,
} from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { SvgXml } from "react-native-svg";

export function Illustration() {
  return (
    <View
      style={styles.panel}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={illustration} width="100%" height="100%" />
    </View>
  );
}

export function Leaves() {
  return (
    <View
      style={styles.leaves}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <SvgXml xml={leavesLeft} {...leavesSize} />
      <SvgXml xml={leavesRight} {...leavesSize} />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    height: illustrationSize.height,
    borderRadius: radius.xl,
    overflow: "hidden",
  },
  leaves: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    justifyContent: "space-between",
    overflow: "hidden",
    pointerEvents: "none",
  },
});
