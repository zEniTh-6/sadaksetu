import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { messageOf } from "../api/client";
import { keepPhoto, type Issue } from "../api/issues";
import { Button, Message } from "../components";
import { photoDoubtText } from "./photoDoubtText";

// The report was sent in any case. The person only chooses whether to send a
// better photo.
export function PhotoDoubt({
  issue,
  onKept,
}: {
  issue: Issue;
  onKept: () => void;
}) {
  const router = useRouter();
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<unknown>();
  if (!issue.photoDoubt) {
    return null;
  }

  async function keep() {
    setSending(true);
    setError(undefined);
    try {
      await keepPhoto(issue.id);
      onKept();
    } catch (problem) {
      setError(problem);
    }
    setSending(false);
  }

  const { isConfirmed } = issue.photoDoubt;
  return (
    <View style={styles.choice}>
      <Message kind="info" {...photoDoubtText(issue.photoDoubt)} />
      {error !== undefined && (
        <Message title="This was not saved" message={messageOf(error)} />
      )}
      {!isConfirmed && (
        <Button label="Submit anyway" loading={isSending} onPress={keep} />
      )}
      <Button
        kind="secondary"
        icon="camera"
        label="Take a new photo"
        disabled={isSending}
        onPress={() => router.push(`/new-photo/${issue.id}`)}
      />
    </View>
  );
}

const styles = StyleSheet.create({ choice: { gap: spacing.sm } });
