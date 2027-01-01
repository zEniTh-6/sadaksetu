import { colors, radius, spacing } from "@sadaksetu/tokens";
import { StyleSheet, View } from "react-native";
import { AppText } from "./AppText";
import { Icon } from "./Icon";
import { IssueImage } from "./IssueImage";

const HEIGHT = 144;

interface ComparedPhoto {
  // Null if the photo may not be shown.
  path: string | null;
  label: string;
  note: string;
}

// Two photos side by side, before and after a repair.
export function ComparePhotos({
  photos,
}: {
  photos: [ComparedPhoto, ComparedPhoto];
}) {
  return (
    <View style={styles.row}>
      {photos.map(({ path, label, note }) => (
        <View key={label} style={styles.photo}>
          {path ? (
            <IssueImage path={path} description={label} height={HEIGHT} />
          ) : (
            <View style={styles.missing}>
              <Icon name="image" color="textGreen" />
              <AppText variant="meta" color="textMuted" align="center">
                Photo not available
              </AppText>
            </View>
          )}
          <AppText variant="labelStrong" color="textDark">
            {label}
          </AppText>
          <AppText variant="meta" color="textMuted">
            {note}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs },
  photo: { flex: 1, gap: spacing.xxs },
  missing: {
    height: HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xxs,
    padding: spacing.xs,
    backgroundColor: colors.greenPale,
    borderRadius: radius.lg,
  },
});
