import type { Issue } from "../api/issues";
import { AppText } from "../components";
import { voiceNote } from "./voice";

interface Props {
  voice: Issue["voice"];
  reader: "CITIZEN" | "OFFICER";
}

export function VoiceNote({ voice, reader }: Props) {
  const note = voiceNote(voice, reader);
  return (
    note && (
      <AppText variant="meta" color="textMuted">
        {note}
      </AppText>
    )
  );
}
