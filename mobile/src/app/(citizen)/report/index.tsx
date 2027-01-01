import { colors, radius, spacing } from "@sadaksetu/tokens";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import {
  Button,
  PhotoCamera,
  Screen,
  ScreenHeader,
  StepProgress,
} from "../../../components";
import { useReportDraft } from "../../../report/ReportDraftProvider";

export default function PhotoStep() {
  const { draft, setPhoto } = useReportDraft();
  return (
    <Screen isFixed header={<ScreenHeader title="Report a road defect" />}>
      <View style={styles.content}>
        <StepProgress step={1} of={4} title="Photo" />
        {draft.photo ? (
          <Preview uri={draft.photo.uri} />
        ) : (
          <PhotoCamera
            hint="Point at the pothole and include some of the road around it. Stay out of the traffic."
            permissionReason="A report needs a photo that you take now."
            onPhoto={setPhoto}
          />
        )}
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
