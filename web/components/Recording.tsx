"use client";

import { useEffect, useState } from "react";
import { getPhoto } from "@/lib/api";
import { useAction } from "@/lib/useAction";
import { messages } from "@/messages";
import { Button } from "./Button";
import { Message } from "./Message";
import styles from "./Recording.module.css";

const { voice } = messages;

// Loads the recording again for every playback, so that the API checks each
// time who listens, and nothing stays in the browser.
export function Recording({ issueId }: { issueId: number }) {
  const [url, setUrl] = useState<string>();
  const { busy, error, run } = useAction();

  useEffect(
    () => () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    },
    [url],
  );

  return (
    <div>
      {url ? (
        <audio
          controls
          autoPlay
          className={styles.player}
          src={url}
          aria-label={voice.recording}
          onEnded={() => setUrl(undefined)}
        />
      ) : (
        <Button
          label={voice.play}
          kind="secondary"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const sound = await getPhoto(`/issues/${issueId}/recording`);
              setUrl(URL.createObjectURL(sound));
            })
          }
        />
      )}
      {error && <Message title={voice.failed} message={error.message} />}
    </div>
  );
}
