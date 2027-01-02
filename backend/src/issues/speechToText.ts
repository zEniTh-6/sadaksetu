import type { RequestHandler } from "express";
import { z } from "zod";
import { AiRefused, createAiClient } from "../ai/AiClient";
import type { AiConfig, VoiceConfig } from "../config";
import { SPEECH_LANGUAGES } from "../domain/recordings";
import { describeError, HttpError } from "../errors";
import { parseInput } from "../validation";
import { checkRecording } from "./recording";

const speechForm = z.strictObject({
  language: z.enum(
    SPEECH_LANGUAGES,
    `Choose one of ${SPEECH_LANGUAGES.join(", ")}`,
  ),
});

// Writes out a recording for the citizen to check. Nothing is stored: only a
// report that is sent keeps its recording.
export function speechToText(
  voice: VoiceConfig,
  ai: AiConfig | null,
): RequestHandler {
  const client =
    voice.isOn && ai
      ? createAiClient({ ...ai, timeoutMs: voice.waitMs })
      : undefined;
  return async (req, res) => {
    const { language } = parseInput(speechForm, req.body ?? {});
    if (!req.file) {
      throw new HttpError(400, "Add a recording.", "RECORDING_INVALID");
    }
    const { content } = checkRecording(req.file.buffer, voice.maxSeconds);
    if (!client) {
      throw unavailable();
    }
    res.set("Cache-Control", "no-store");
    try {
      res.json({ text: (await client.writeOut(content, language)).text });
    } catch (error) {
      if (error instanceof AiRefused) {
        res.json({ text: null });
        return;
      }
      console.error(`speech to text: ${describeError(error)}`);
      throw unavailable();
    }
  };
}

const unavailable = () =>
  new HttpError(
    503,
    "The text cannot be written now. You can send the recording without it.",
    "SPEECH_UNAVAILABLE",
  );
