import { spacing } from "@sadaksetu/tokens";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  Button,
  Screen,
  ScreenHeader,
  StepProgress,
  TextField,
} from "../../../components";
import type { VoiceSettings } from "../../../api/issues";
import { readCity } from "../../../offline/refresh";
import { MAX_DESCRIPTION } from "../../../report/draft";
import { useReportDraft } from "../../../report/ReportDraftProvider";
import { VoiceMessage } from "../../../report/VoiceMessage";

export default function DescriptionStep() {
  const router = useRouter();
  const { draft, setDescription } = useReportDraft();
  const [isProblemShown, setProblemShown] = useState(false);
  const [voice, setVoice] = useState<VoiceSettings>();
  const isEmpty = draft.description.trim() === "" && !draft.recording;

  useEffect(() => {
    void readCity().then((city) => setVoice(city?.voice ?? undefined));
  }, []);

  function next() {
    if (isEmpty) {
      setProblemShown(true);
    } else {
      router.push("/report/same-problem");
    }
  }

  return (
    <Screen header={<ScreenHeader title="Describe the problem" />}>
      <View style={styles.content}>
        <StepProgress step={3} of={4} title="Description" />
        <TextField
          label="What is wrong with the road?"
          multiline
          value={draft.description}
          onChangeText={setDescription}
          maxLength={MAX_DESCRIPTION}
          placeholder="For example: deep pothole near the bus stop, two-wheelers slip at night"
          hint={`English, Marathi or Hindi. ${draft.description.length} of ${MAX_DESCRIPTION} characters`}
          error={
            isProblemShown && isEmpty
              ? "Write a few words about the problem"
              : undefined
          }
        />
        {voice && <VoiceMessage settings={voice} />}
        <Button size="large" label="Next" onPress={next} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing.md, paddingHorizontal: spacing.md },
});
