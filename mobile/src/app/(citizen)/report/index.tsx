import { colors, radius, spacing } from "@sadaksetu/tokens";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Image } from "expo-image";
import { useIsFocused, useRouter } from "expo-router";
import { useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import {
  AppText,
  Button,
  EmptyState,
  Message,
  Screen,
  ScreenHeader,
  StepProgress,
} from "../../../components";
import { preparePhoto } from "../../../report/preparePhoto";
import { useReportDraft } from "../../../report/ReportDraftProvider";

export default function PhotoStep() {
  const { draft } = useReportDraft();
  return (
    <Screen isFixed header={<ScreenHeader title="Report a road defect" />}>
      <View style={styles.content}>
        <StepProgress step={1} of={4} title="Photo" />
        {draft.photo ? <Preview uri={draft.photo.uri} /> : <Camera />}
      </View>
    </Screen>
  );
}

function Preview({ uri }: { uri: string }) {
  const router = useRouter();
  const { setPhoto } = useReportDraft();
  return (
    <>
      <View style={styles.frame}>
        <Image
          source={{ uri }}
          contentFit="cover"
          style={styles.picture}
          accessibilityLabel="The photo you took"
        />
      </View>
      <Button
        size="large"
        label="Use this photo"
        onPress={() => router.push("/report/location")}
      />
      <Button
        kind="secondary"
        icon="refresh"
        label="Take it again"
        onPress={() => setPhoto(undefined)}
      />
    </>
  );
}

function Camera() {
  const { setPhoto } = useReportDraft();
  const [permission, requestPermission] = useCameraPermissions();
  const isFocused = useIsFocused();
  const camera = useRef<CameraView>(null);
  const [isReady, setReady] = useState(false);
  const [isBusy, setBusy] = useState(false);
  const [hasFailed, setFailed] = useState(false);

  async function takePhoto() {
    setBusy(true);
    setFailed(false);
    const capturedAt = new Date().toISOString();
    try {
      const photo = await camera.current!.takePictureAsync({ quality: 1 });
      setPhoto({ uri: await preparePhoto(photo), capturedAt });
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  if (!permission) {
    return null;
  }
  if (!permission.granted) {
    return (
      <EmptyState
        kind="error"
        title="The camera is needed"
        message="A report needs a photo that you take now. Allow the camera to continue."
        actionLabel={
          permission.canAskAgain ? "Allow the camera" : "Open settings"
        }
        onAction={
          permission.canAskAgain
            ? requestPermission
            : () => Linking.openSettings()
        }
      />
    );
  }
  return (
    <>
      <AppText variant="bodyLarge" color="textMuted">
        Point at the pothole and include some of the road around it. Stay out of
        the traffic.
      </AppText>
      <View style={styles.frame}>
        {isFocused && (
          <CameraView
            ref={camera}
            style={styles.picture}
            facing="back"
            onCameraReady={() => setReady(true)}
            onMountError={() => setFailed(true)}
          />
        )}
      </View>
      {hasFailed && (
        <Message
          title="The photo was not taken"
          message="Close other apps that use the camera and try again."
        />
      )}
      <Button
        size="large"
        icon="camera"
        label="Take photo"
        onPress={takePhoto}
        loading={isBusy}
        disabled={!isReady}
      />
    </>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, gap: spacing.sm, paddingHorizontal: spacing.md },
  frame: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: colors.photoLabel,
    borderRadius: radius.xl,
  },
  picture: { flex: 1 },
});
