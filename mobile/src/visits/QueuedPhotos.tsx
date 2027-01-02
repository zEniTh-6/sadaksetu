import { radius, spacing } from "@sadaksetu/tokens";
import { Image } from "expo-image";
import { StyleSheet, View } from "react-native";
import { AppText, Card, Message, SectionTitle } from "../components";
import { formatDateTime } from "../lib/dates";
import type { QueuedVisit } from "./visit";

export function QueuedPhotos({ photos, hasFinding }: QueuedVisit) {
  if (photos.length === 0 && !hasFinding) {
    return null;
  }
  return (
    <>
      {photos.length > 0 && (
        <Card>
          <View style={styles.section}>
            <SectionTitle
              title="Your site photo"
              note="Saved on this phone, not sent yet"
            />
            {photos.map(({ uri, capturedAt }) => (
              <View key={uri} style={styles.photo}>
                <Image
                  source={{ uri }}
                  contentFit="cover"
                  style={styles.picture}
                  accessibilityLabel="Your site photo"
                />
                <AppText variant="meta" color="textMuted">
                  {`Taken ${formatDateTime(capturedAt)}`}
                </AppText>
              </View>
            ))}
          </View>
        </Card>
      )}
      {hasFinding && (
        <Message
          kind="info"
          icon="schedule"
          title="Your finding is saved on this phone"
          message="It is sent after your photo when there is a connection."
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  photo: { gap: spacing.xxs },
  picture: { height: 220, borderRadius: radius.lg },
});
