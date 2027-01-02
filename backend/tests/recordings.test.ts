import {
  checkedText,
  isRecordingDone,
  shownText,
  type RecordingFacts,
  type TextState,
} from "../src/domain/recordings";
import { checkRecording, maxRecordingBytes } from "../src/issues/recording";
import { createRecording } from "./recordingFiles";

const NOW = new Date("2027-06-30T06:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const facts = (changes: Partial<RecordingFacts> = {}): RecordingFacts => ({
  status: "RESOLVED",
  closure: null,
  feedbackUntil: ago(1),
  hasOpenDispute: false,
  hasOpenDetails: false,
  ...changes,
});
const closed = (
  type: "REJECTED" | "WITHDRAWN" | "DUPLICATE",
  days: number,
) => ({
  status: "REPORTED" as const,
  closure: { type, reason: "x", closedAt: ago(days) },
  feedbackUntil: null,
});

test.each<[string, Partial<RecordingFacts>, boolean]>([
  ["resolved, the time for feedback is over", {}, true],
  ["resolved, feedback is still possible", { feedbackUntil: ago(-1) }, false],
  ["resolved with an open dispute", { hasOpenDispute: true }, false],
  ["reopened", { status: "IN_PROGRESS", feedbackUntil: null }, false],
  ["open", { status: "REPORTED", feedbackUntil: null }, false],
  ["withdrawn just now", closed("WITHDRAWN", 0), true],
  ["rejected, details can still be added", closed("REJECTED", 13), false],
  ["rejected, the time for details is over", closed("REJECTED", 14), true],
  [
    "rejected, an Admin has to decide about details",
    { ...closed("REJECTED", 30), hasOpenDetails: true },
    false,
  ],
  ["a duplicate, which follows its main issue", closed("DUPLICATE", 99), false],
])("%s: the recording goes is %s", (_name, changes, isDone) => {
  expect(isRecordingDone(facts(changes), 14, NOW)).toBe(isDone);
});

test.each<[TextState, string | null, string | null, string]>([
  ["CITIZEN", "Pothole", "Pothole", "Pothole"],
  ["OFFICER", "Pothole", "Pothole", "Pothole"],
  ["UNCHECKED", "Pothole", null, "Pothole"],
  ["WAITING", null, null, "Voice message, not written out yet"],
  ["NOT_TRANSCRIBED", null, null, "Voice message, not transcribed"],
])("a text that is %s", (textState, description, checked, shown) => {
  const issue = {
    description,
    voice: { language: "mr" as const, textState, isKept: true },
  };
  expect(checkedText(issue)).toBe(checked);
  expect(shownText(issue)).toBe(shown);
});

describe("the file", () => {
  test("keeps only the sound", () => {
    const named = createRecording({ seconds: 2, extra: "Asha's phone" });
    const { content, durationMs } = checkRecording(named, 60);
    expect(durationMs).toBe(2000);
    expect(content.toString("latin1")).not.toContain("Asha");
    expect(checkRecording(content, 60).content).toEqual(content);
    expect(content.length).toBe(44 + 2 * 16_000 * 2);
  });

  test("may be a little longer than the app allows", () => {
    expect(
      checkRecording(createRecording({ seconds: 11 }), 10).durationMs,
    ).toBe(11_000);
    expect(maxRecordingBytes(60)).toBeGreaterThan(65 * 48_000 * 2);
  });

  test.each([
    ["no WAV file", Buffer.from("hello")],
    ["cut off", createRecording({}).subarray(0, 20)],
    ["empty", createRecording({ seconds: 0 })],
    ["too long", createRecording({ seconds: 20 })],
    ["two channels", createRecording({ channels: 2 })],
    ["another rate", createRecording({ rate: 4000 })],
    ["a photo", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
  ])("is refused if it is %s", (_name, file) => {
    expect(() => checkRecording(file, 10)).toThrow(/recording/i);
  });
});
