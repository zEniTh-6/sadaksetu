import { Recording } from "@/components/Recording";
import type { IssueSummary } from "@/lib/issues";
import { messages } from "@/messages";

const { voice: texts } = messages;

interface Props {
  issue: Pick<IssueSummary, "id" | "description" | "voice">;
  className: string;
}

// With the recording, if the citizen sent a voice message.
export function Description({ issue, className }: Props) {
  const { id, description, voice } = issue;
  return (
    <>
      <p className={className}>{description}</p>
      {voice && (
        <>
          <p>{texts.states[voice.textState]}</p>
          <p>{texts.spoken(texts.languages[voice.language])}</p>
          {voice.isKept ? <Recording issueId={id} /> : <p>{texts.deleted}</p>}
        </>
      )}
    </>
  );
}
