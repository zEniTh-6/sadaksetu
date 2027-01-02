import { radius, spacing } from "@sadaksetu/tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  Message,
  Screen,
  ScreenHeader,
  SectionTitle,
} from "../components";
import { formatDateTime } from "../lib/dates";
import { isWaiting, titleOf, type QueuedItem } from "../offline/actions";
import { deleteItem, sendNow, tryAgain, useQueue } from "../offline/queue";
import { photoUri } from "../offline/queueFiles";

export default function WaitingScreen() {
  const items = useQueue();
  return (
    <Screen header={<ScreenHeader title="Waiting to send" />}>
      <View style={styles.content}>
        {items.some(isWaiting) && (
          <>
            <AppText color="textMuted">
              These are saved on this phone. They are sent while the app is open
              and there is a connection.
            </AppText>
            <Button icon="refresh" label="Try now" onPress={sendNow} />
          </>
        )}
        {items.map((item) => (
          <Item key={item.id} item={item} />
        ))}
        {items.length === 0 && (
          <EmptyState
            title="Everything was sent"
            message="Without a connection, what you send waits here."
          />
        )}
      </View>
    </Screen>
  );
}

function Item({ item }: { item: QueuedItem }) {
  const router = useRouter();
  const [isAsking, setAsking] = useState(false);
  const { refusal, action, photos } = item;
  const hasReport = action.type === "REPORT" || action.type === "SUPPORT";
  return (
    <Card>
      <View style={styles.item}>
        <SectionTitle title={titleOf(item)} note={item.about} />
        {photos.length > 0 && (
          <Image
            source={{ uri: photoUri(item, photos[0].name) }}
            contentFit="cover"
            style={styles.photo}
            accessibilityLabel="The photo that waits"
          />
        )}
        <AppText variant="meta" color="textMuted">
          {`Saved ${formatDateTime(item.savedAt)}${photos.length > 1 ? `, ${photos.length} photos` : ""}`}
        </AppText>
        {refusal && (
          <Message title="SMKC did not accept this" message={refusal.message} />
        )}
        {refusal && hasReport && (
          <Button
            label={
              action.type === "SUPPORT"
                ? "Send mine as a new report"
                : "Change and send again"
            }
            onPress={() => router.push(`/report?from=${item.id}`)}
          />
        )}
        {refusal && !hasReport && (
          <Button
            kind="secondary"
            icon="refresh"
            label="Try again"
            onPress={() => void tryAgain(item)}
          />
        )}
        {isAsking ? (
          <>
            <Message
              title="Delete this?"
              message="It was not sent. The photos are only on this phone and will be gone."
            />
            <Button label="Yes, delete it" onPress={() => deleteItem(item)} />
            <Button
              kind="secondary"
              label="Keep it"
              onPress={() => setAsking(false)}
            />
          </>
        ) : (
          <Button
            kind="secondary"
            icon="close"
            label="Delete"
            onPress={() => setAsking(true)}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
  item: { gap: spacing.sm },
  photo: { height: 160, borderRadius: radius.lg },
});
