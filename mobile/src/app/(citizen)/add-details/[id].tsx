import { colors, radius, spacing } from "@sadaksetu/tokens";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ApiError, messageOf } from "../../../api/client";
import { addDetails } from "../../../api/issues";
import {
  AppText,
  Button,
  Message,
  PhotoCamera,
  Screen,
  ScreenHeader,
  TextField,
} from "../../../components";
import type { PhoneLocation, ReportPhoto } from "../../../report/draft";
import { findPhoneLocation } from "../../../report/phoneLocation";

const MAX_DETAILS = 1000;

export default function AddDetailsScreen() {
  const router = useRouter();
  const { id, question } = useLocalSearchParams<{
    id: string;
    question?: string;
  }>();
  const [clientRequestId] = useState(randomUUID);
  const [details, setDetails] = useState("");
  const [photo, setPhoto] = useState<ReportPhoto>();
  const [isCameraOpen, setCameraOpen] = useState(false);
  const [isChecked, setChecked] = useState(false);
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<unknown>();
  const location = useRef<Promise<PhoneLocation>>(undefined);
  const title = question ? "Answer SMKC" : "Add details";

  async function send() {
    setChecked(true);
    if (!details.trim()) {
      return;
    }
    setSending(true);
    setError(undefined);
    try {
      await addDetails(id, {
        clientRequestId,
        question,
        details,
        photo,
        phoneLocation: (photo && (await location.current)) ?? {
          state: "unavailable",
        },
      });
      router.back();
    } catch (problem) {
      setError(problem);
      setSending(false);
    }
  }

  if (isCameraOpen) {
    return (
      <Screen isFixed header={<ScreenHeader title={title} />}>
        <View style={styles.camera}>
          <PhotoCamera
            hint="Show the pothole and something that helps to find it. Stay out of the traffic."
            permissionReason="SMKC needs a photo that you take now."
            onPhoto={(taken) => {
              location.current = findPhoneLocation();
              setPhoto(taken);
              setCameraOpen(false);
            }}
          />
          <Button
            kind="secondary"
            label="Go on without a photo"
            onPress={() => setCameraOpen(false)}
          />
        </View>
      </Screen>
    );
  }
  return (
    <Screen header={<ScreenHeader title={title} />}>
      <View style={styles.form}>
        <TextField
          label={question ? "Your answer" : "What should SMKC know?"}
          multiline
          value={details}
          onChangeText={setDetails}
          maxLength={MAX_DETAILS}
          editable={!isSending}
          error={
            isChecked && !details.trim()
              ? "Write what you want to add"
              : undefined
          }
          hint={`${details.length} of ${MAX_DETAILS} characters`}
        />
        {photo ? (
          <>
            <Image
              source={{ uri: photo.uri }}
              contentFit="cover"
              style={styles.picture}
              accessibilityLabel="Your new photo"
            />
            <Button
              kind="secondary"
              icon="close"
              label="Remove the photo"
              disabled={isSending}
              onPress={() => setPhoto(undefined)}
            />
          </>
        ) : (
          <Button
            kind="secondary"
            icon="addPhoto"
            label="Add a photo (optional)"
            disabled={isSending}
            onPress={() => setCameraOpen(true)}
          />
        )}
        <AppText variant="meta" color="textMuted">
          You can send this only once. The time and the location of the phone
          are sent with a photo.
        </AppText>
        {error !== undefined && (
          <Message
            title="This was not sent"
            message={
              error instanceof ApiError && error.status === 0
                ? `${error.message} Keep the app open and try again.`
                : messageOf(error)
            }
          />
        )}
        <Button size="large" label="Send" loading={isSending} onPress={send} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, gap: spacing.sm, paddingHorizontal: spacing.md },
  form: { gap: spacing.md, paddingHorizontal: spacing.md },
  picture: {
    height: 240,
    backgroundColor: colors.greenPale,
    borderRadius: radius.xl,
  },
});
