import { spacing } from "@sadaksetu/tokens";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { VoiceSettings } from "../api/issues";
import { writeOut } from "../api/speech";
import { AppText, Button, Card, Message, Tabs } from "../components";
import { readCopy, saveCopy } from "../lib/savedCopy";
import type { VoiceRecording } from "./draft";
import { useReportDraft } from "./ReportDraftProvider";
import { useRecorder } from "./useRecorder";
import { EXPLANATION, formatSeconds, LANGUAGES } from "./voice";

const EXPLAINED = "voice-explained";
const SECOND = 1000;

const LATER =
  "You can send your report with the recording only. SMKC adds the text later.";

const NOTICES = {
  REFUSED: {
    title: "The microphone is not allowed",
    message:
      "You can type the description. To record, allow the microphone for this app in the settings of your phone.",
  },
  FAILED: {
    title: "The recording did not work",
    message: "Try again, or type the description.",
  },
  LATER: { title: "The text could not be written now", message: LATER },
  NOT_UNDERSTOOD: {
    title: "The words were not understood",
    message:
      "You can record again or type a few words. You can also send the recording only, and an Officer listens to it.",
  },
  OTHER: {
    title: "Your recording is saved",
    message: "An Officer listens to it. You can also type a few words.",
  },
  WRITTEN: {
    title: "Your words are in the description",
    message: "Read them and correct what is wrong.",
  },
};

// The parent hides this when SMKC has switched voice off.
export function VoiceMessage({ settings }: { settings: VoiceSettings }) {
  const { draft, setRecording, addWrittenText } = useReportDraft();
  const { recording } = draft;
  const [language, setLanguage] = useState<VoiceRecording["language"]>(
    recording?.language ?? "mr",
  );
  const [isExplained, setExplained] = useState<boolean>();
  const [isExplaining, setExplaining] = useState(false);
  const [isWriting, setWriting] = useState(false);
  const [notice, setNotice] = useState<keyof typeof NOTICES>();
  // Goes up when an answer that is still on its way does not count anymore.
  const run = useRef(0);
  const isOnPage = useRef(true);

  useEffect(() => {
    void readCopy(EXPLAINED).then((copy) => setExplained(copy !== undefined));
  }, []);

  async function keep(made: VoiceRecording) {
    setRecording(made);
    if (!isOnPage.current) {
      return;
    }
    if (made.language === "OTHER") {
      setNotice("OTHER");
      return;
    }
    const own = ++run.current;
    const isCurrent = () => own === run.current;
    setWriting(true);
    try {
      const text = await Promise.race([
        writeOut(made),
        tooLate(settings.waitSeconds),
      ]);
      if (isCurrent()) {
        if (text) {
          addWrittenText(text);
        }
        setNotice(text ? "WRITTEN" : "NOT_UNDERSTOOD");
      }
    } catch {
      if (isCurrent()) {
        setNotice("LATER");
      }
    } finally {
      if (isCurrent()) {
        run.current++;
        setWriting(false);
      }
    }
  }

  const { seconds, start, stop } = useRecorder(
    settings.maxSeconds,
    (uri) => void keep({ uri, language }),
    setNotice,
  );

  // On the next page nobody would see a text that arrives now.
  useFocusEffect(
    useCallback(() => {
      isOnPage.current = true;
      return () => {
        isOnPage.current = false;
        run.current++;
        setWriting(false);
        void stop();
      };
    }, [stop]),
  );

  function record() {
    if (!isExplained) {
      setExplaining(true);
      return;
    }
    setNotice(undefined);
    void start();
  }

  function accept() {
    setExplained(true);
    setExplaining(false);
    void saveCopy(EXPLAINED, true);
    setNotice(undefined);
    void start();
  }

  function remove() {
    run.current++;
    setWriting(false);
    setNotice(undefined);
    setRecording(undefined);
  }

  if (isExplaining) {
    return (
      <Card>
        <View style={styles.section}>
          <AppText variant="labelStrong" color="textDark">
            Before you record
          </AppText>
          {EXPLANATION.map((text) => (
            <AppText key={text}>{text}</AppText>
          ))}
          <Button label="I understand, record" onPress={accept} />
          <Button
            kind="secondary"
            label="I prefer to type"
            onPress={() => setExplaining(false)}
          />
        </View>
      </Card>
    );
  }
  const isRecording = seconds !== undefined;
  return (
    <Card>
      <View style={styles.section}>
        <AppText variant="labelStrong" color="textDark">
          Or say it
        </AppText>
        {isRecording ? (
          <>
            <AppText variant="input" accessibilityLiveRegion="polite">
              {`Recording, ${formatSeconds(seconds)} of ${formatSeconds(settings.maxSeconds)}`}
            </AppText>
            <Button label="Stop" onPress={() => void stop()} />
          </>
        ) : recording ? (
          <>
            <AppText>
              {isWriting
                ? "Writing down what you said. You can also go on without waiting."
                : "Your recording goes with the report."}
            </AppText>
            <Button
              kind="secondary"
              label="Delete the recording"
              onPress={remove}
            />
          </>
        ) : (
          <>
            <Tabs tabs={LANGUAGES} selected={language} onSelect={setLanguage} />
            <Button
              kind="secondary"
              label="Record a voice message"
              disabled={isExplained === undefined}
              onPress={record}
            />
          </>
        )}
        {notice && !isRecording && !isWriting && (
          <Message kind="info" {...NOTICES[notice]} />
        )}
      </View>
    </Card>
  );
}

const tooLate = (seconds: number) =>
  new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("too late")), seconds * SECOND),
  );

const styles = StyleSheet.create({ section: { gap: spacing.sm } });
