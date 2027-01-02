import { colors, radius, spacing } from "@sadaksetu/tokens";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { ApiError, messageOf } from "../api/client";
import type { Evidence } from "../api/jobs";
import {
  AppText,
  Button,
  Message,
  PhotoCamera,
  Screen,
  ScreenHeader,
  TextField,
} from "../components";
import type { PhoneLocation, ReportPhoto } from "../report/draft";
import { NotSavedError } from "../lib/notSaved";
import { useIsOpen } from "../lib/useIsOpen";
import { findPhoneLocation } from "../report/phoneLocation";

const MAX_NOTE = 1000;

interface Props {
  title: string;
  hint: string;
  maxPhotos: number;
  overlay?: ReactNode;
  cameraAction?: ReactNode;
  // Without it, there is no field for a note.
  noteLabel?: string;
  sendLabel: string;
  sendNote: string;
  // Ends when the photos are sent, or saved on the phone for later.
  send: (evidence: Evidence, isOpen: () => boolean) => Promise<void>;
}

// Takes the photos first, and then shows them with a note before sending.
export function EvidenceForm({
  title,
  hint,
  maxPhotos,
  overlay,
  cameraAction,
  noteLabel,
  sendLabel,
  sendNote,
  send,
}: Props) {
  const router = useRouter();
  const isOpen = useIsOpen();
  const [clientRequestId] = useState(randomUUID);
  const [photos, setPhotos] = useState<ReportPhoto[]>([]);
  const [isCameraOpen, setCameraOpen] = useState(true);
  const [note, setNote] = useState("");
  const [isSending, setSending] = useState(false);
  const [error, setError] = useState<unknown>();
  const location = useRef<Promise<PhoneLocation>>(undefined);

  function addPhoto(photo: ReportPhoto) {
    location.current = findPhoneLocation();
    setPhotos((before) => [...before, photo]);
    setCameraOpen(false);
  }

  function removePhoto(uri: string) {
    const left = photos.filter((photo) => photo.uri !== uri);
    setPhotos(left);
    setCameraOpen(left.length === 0);
  }

  async function submit() {
    setSending(true);
    setError(undefined);
    try {
      const phoneLocation = await location.current!;
      await send({ clientRequestId, photos, note, phoneLocation }, isOpen);
      if (isOpen()) {
        router.back();
      }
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
            hint={hint}
            permissionReason="SMKC needs a photo that you take now."
            overlay={overlay}
            onPhoto={addPhoto}
          />
          {cameraAction}
          {photos.length > 0 && (
            <Button
              kind="secondary"
              label="Back to the photos"
              onPress={() => setCameraOpen(false)}
            />
          )}
        </View>
      </Screen>
    );
  }
  return (
    <Screen header={<ScreenHeader title={title} />}>
      <View style={styles.form}>
        {photos.map(({ uri }, index) => (
          <View key={uri} style={styles.photo}>
            <Image
              source={{ uri }}
              contentFit="cover"
              style={styles.picture}
              accessibilityLabel={`Photo ${index + 1}`}
            />
            <Button
              kind="secondary"
              icon="refresh"
              label={photos.length > 1 ? "Remove this photo" : "Take it again"}
              disabled={isSending}
              onPress={() => removePhoto(uri)}
            />
          </View>
        ))}
        {maxPhotos > 1 && photos.length < maxPhotos && (
          <Button
            kind="secondary"
            icon="addPhoto"
            label="Add another photo"
            disabled={isSending}
            onPress={() => setCameraOpen(true)}
          />
        )}
        {noteLabel && (
          <TextField
            label={noteLabel}
            multiline
            value={note}
            onChangeText={setNote}
            maxLength={MAX_NOTE}
            editable={!isSending}
            hint={`${note.length} of ${MAX_NOTE} characters`}
          />
        )}
        <AppText variant="meta" color="textMuted">
          {sendNote}
        </AppText>
        {error !== undefined && (
          <Message
            title={
              error instanceof NotSavedError
                ? "Not saved"
                : "The photos were not sent"
            }
            message={
              error instanceof ApiError && error.status === 0
                ? `${error.message} Your photos are still here. Keep the app open and try again.`
                : messageOf(error)
            }
          />
        )}
        <Button
          size="large"
          label={error === undefined ? sendLabel : "Try again"}
          loading={isSending}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, gap: spacing.sm, paddingHorizontal: spacing.md },
  form: { gap: spacing.md, paddingHorizontal: spacing.md },
  photo: { gap: spacing.xs },
  picture: {
    height: 240,
    backgroundColor: colors.greenPale,
    borderRadius: radius.xl,
  },
});
