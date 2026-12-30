import { spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";

interface Props {
  title: string;
  note?: string;
}

export function SectionTitle({ title, note }: Props) {
  return (
    <View style={styles.section}>
      <AppText variant="title" color="textDark" accessibilityRole="header">
        {title}
      </AppText>
      {note && (
        <AppText variant="meta" color="textMuted">
          {note}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.xxs },
});
