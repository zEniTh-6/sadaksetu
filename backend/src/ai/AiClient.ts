import { z } from "zod";
import type { AiConfig } from "../config";
import type { SpeechLanguage } from "../domain/recordings";

const share = z.number().min(0).max(1);

const model = z.object({
  name: z.string().min(1).max(60),
  version: z.string().min(1).max(40),
});

const photoVerdict = z.object({
  verdict: z.enum(["VALID", "INVALID", "UNCERTAIN"]),
  reason: z.enum([
    "POTHOLE",
    "UNSURE",
    "PERSON",
    "SCREEN",
    "INDOOR",
    "DOCUMENT",
    "OBJECT",
  ]),
  confidence: share,
  model,
});

const photoRisk = z.object({
  result: z
    .object({
      risk: share,
      level: z.enum(["LOW", "MEDIUM", "HIGH"]),
      count: z.number().int().min(1).max(999),
      size: share,
      confidence: share,
    })
    .nullable(),
  model,
});

const fingerprint = z.object({
  fingerprint: z.string().regex(/^[0-9a-f]{16}$/),
  model,
});

const speechText = z.object({
  // Null when nothing was understood.
  text: z.string().trim().min(1).nullable(),
  model,
});

const textSimilarity = z.object({ similarities: z.array(share), model });

export type AiModel = z.infer<typeof model>;
export type PhotoVerdict = z.infer<typeof photoVerdict>;
export type PhotoRisk = z.infer<typeof photoRisk>;
export type Fingerprint = z.infer<typeof fingerprint>;
export type TextSimilarity = z.infer<typeof textSimilarity>;
export type SpeechText = z.infer<typeof speechText>;

// The only way to the AI service. Photos are small copies without EXIF data.
export interface AiClient {
  validatePhoto(photo: Buffer): Promise<PhotoVerdict>;
  // The result is null when no pothole was found.
  rateRisk(photo: Buffer): Promise<PhotoRisk>;
  fingerprint(photo: Buffer): Promise<Fingerprint>;
  // One similarity for each of the others, in the same order.
  compareTexts(text: string, others: string[]): Promise<TextSimilarity>;
  writeOut(recording: Buffer, language: SpeechLanguage): Promise<SpeechText>;
}

// The service is down, slow, busy or not set up correctly.
export class AiUnavailable extends Error {
  override name = "AiUnavailable";

  constructor(readonly code: string) {
    super("The AI service cannot be used");
  }
}

// The service works, but cannot check this one photo or text.
export class AiRefused extends Error {
  override name = "AiRefused";

  constructor(readonly code: string) {
    super("The AI service cannot check this");
  }
}

const REFUSED = [413, 422];

export function createAiClient({ url, key, timeoutMs }: AiConfig): AiClient {
  async function post<T>(
    path: string,
    type: string,
    body: Uint8Array<ArrayBuffer> | string,
    answer: z.ZodType<T>,
  ): Promise<T> {
    let response: Response;
    let content: string;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      response = await fetch(new URL(path, url), {
        method: "POST",
        headers: { "content-type": type, "x-ai-key": key },
        body,
        redirect: "error",
        signal,
      });
      content = await response.text();
    } catch {
      throw new AiUnavailable(signal.aborted ? "AI_TIMEOUT" : "AI_NOT_REACHED");
    }
    if (REFUSED.includes(response.status)) {
      throw new AiRefused(`AI_STATUS_${response.status}`);
    }
    if (!response.ok) {
      throw new AiUnavailable(`AI_STATUS_${response.status}`);
    }
    const result = answer.safeParse(parseJson(content));
    if (!result.success) {
      throw new AiUnavailable("AI_WRONG_ANSWER");
    }
    return result.data;
  }

  const sendPhoto = <T>(path: string, photo: Buffer, answer: z.ZodType<T>) =>
    post(path, "image/jpeg", new Uint8Array(photo), answer);

  return {
    validatePhoto: (photo) => sendPhoto("/validate-photo", photo, photoVerdict),
    rateRisk: (photo) => sendPhoto("/risk", photo, photoRisk),
    fingerprint: (photo) => sendPhoto("/fingerprint", photo, fingerprint),
    writeOut: (recording, language) =>
      post(
        `/speech-to-text/${language}`,
        "audio/wav",
        new Uint8Array(recording),
        speechText,
      ),
    compareTexts: async (text, others) => {
      const result = await post(
        "/text-similarity",
        "application/json",
        JSON.stringify({ text, others }),
        textSimilarity,
      );
      if (result.similarities.length !== others.length) {
        throw new AiUnavailable("AI_WRONG_ANSWER");
      }
      return result;
    },
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
