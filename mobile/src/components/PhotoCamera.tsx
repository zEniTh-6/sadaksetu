import { colors, radius } from "@sadaksetu/tokens";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useIsFocused } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { Linking, StyleSheet, View } from "react-native";
import type { ReportPhoto } from "../report/draft";
import { preparePhoto } from "../report/preparePhoto";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Message } from "./Message";

interface Props {
  hint: string;
  permissionReason: string;
  // Lies on the picture of the camera, and is not part of the photo.
  overlay?: ReactNode;
  onPhoto: (photo: ReportPhoto) => void;
}

export function PhotoCamera({
  hint,
  permissionReason,
  overlay,
  onPhoto,
}: Props) {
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
      onPhoto({ uri: await preparePhoto(photo), capturedAt });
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
        message={`${permissionReason} Allow the camera to continue.`}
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
        {hint}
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
        {overlay && (
          <View style={styles.overlay} pointerEvents="none">
            {overlay}
          </View>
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
  frame: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: colors.photoLabel,
    borderRadius: radius.xl,
  },
  picture: { flex: 1 },
  overlay: { position: "absolute", inset: 0, opacity: 0.35 },
});
