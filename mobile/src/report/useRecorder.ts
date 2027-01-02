import { requestRecordingPermissionsAsync, useAudioStream } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

// What the speech models need. A phone that cannot do it uses another rate.
const FORMAT = { sampleRate: 16_000, channels: 1, encoding: "int16" } as const;

export type RecorderProblem = "REFUSED" | "FAILED";

// Records a WAV file in the cache of the phone. It stops by itself at the limit
// and when the app goes to the background.
export function useRecorder(
  maxSeconds: number,
  onRecorded: (uri: string) => void,
  onProblem: (problem: RecorderProblem) => void,
) {
  const { stream } = useAudioStream(FORMAT);
  const [seconds, setSeconds] = useState<number>();
  const isOn = useRef(false);
  const callbacks = useRef({ onRecorded, onProblem });
  useEffect(() => {
    callbacks.current = { onRecorded, onProblem };
  });

  const stop = useCallback(async () => {
    if (!isOn.current) {
      return;
    }
    isOn.current = false;
    setSeconds(undefined);
    try {
      const { uri } = await stream.stopFileRecordingAsync();
      callbacks.current.onRecorded(uri);
    } catch {
      callbacks.current.onProblem("FAILED");
    } finally {
      stream.stop();
    }
  }, [stream]);

  async function start() {
    if (isOn.current) {
      return;
    }
    isOn.current = true;
    try {
      const { granted } = await requestRecordingPermissionsAsync();
      if (!granted) {
        isOn.current = false;
        onProblem("REFUSED");
        return;
      }
      await stream.start();
      await stream.startFileRecordingAsync({ format: "wav" });
      setSeconds(0);
    } catch {
      isOn.current = false;
      try {
        stream.stop();
      } catch {
        // It never started.
      }
      onProblem("FAILED");
    }
  }

  const isRecording = seconds !== undefined;
  useEffect(() => {
    if (!isRecording) {
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const passed = (Date.now() - startedAt) / 1000;
      if (passed >= maxSeconds) {
        void stop();
      } else {
        setSeconds(passed);
      }
    }, 250);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        void stop();
      }
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [isRecording, maxSeconds, stop]);

  return { seconds, start, stop };
}
