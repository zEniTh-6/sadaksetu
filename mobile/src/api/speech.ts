import { File } from "expo-file-system";
import type { VoiceRecording } from "../report/draft";
import { callApi } from "./client";

// Null if nothing was understood. The server keeps nothing of it.
export async function writeOut({
  uri,
  language,
}: VoiceRecording): Promise<string | null> {
  const form = new FormData();
  form.append("language", language);
  form.append("recording", new File(uri));
  const { text } = await callApi<{ text: string | null }>(
    "/issues/speech-to-text",
    { method: "POST", form },
  );
  return text;
}
