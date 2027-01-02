import { sendReport } from "../src/api/issues";
import { writeOut } from "../src/api/speech";
import type { Action } from "../src/offline/actions";
import { closeQueue, openQueue, sendNow, submit } from "../src/offline/queue";
import { isQueued, readItems } from "../src/offline/queueFiles";
import {
  draftFrom,
  isReady,
  startDraft,
  type ReadyReport,
} from "../src/report/draft";
import { EXPLANATION, voiceNote, withWrittenText } from "../src/report/voice";
import { saveSession } from "../src/session/session";
import { storage } from "./fakeFiles";

const fetchMock = jest.fn();
const photo = { uri: "camera/1.jpg", capturedAt: "2027-01-05T06:30:00.000Z" };
const recording = { uri: "cache/voice.wav", language: "mr" as const };
const pin = { latitude: 16.8524, longitude: 74.5815 };
const report: ReadyReport = {
  ...startDraft("3f0c0f9e-8a51-4f0e-9a36-0d8f4f1f5c11"),
  phoneLocation: { state: "denied" },
  photo,
  pin,
  recording,
};
const action: Action = {
  type: "REPORT",
  report: { description: "", pin, phoneLocation: { state: "denied" } },
};
const reply = (status: number, body: object) => ({
  ok: status < 400,
  status,
  headers: { get: () => null },
  json: async () => body,
});
const formOf = (call: number) => fetchMock.mock.calls[call][1].body as FormData;
const settle = async () => {
  for (let count = 0; count < 50; count++) {
    await Promise.resolve();
  }
};

beforeEach(async () => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  closeQueue();
  storage.reset();
  storage.put(photo.uri);
  storage.put(recording.uri, "sound");
  await saveSession({
    user: { id: 1, role: "CITIZEN", fullName: "Asha", phone: "9876543210" },
    accessToken: "a",
    refreshToken: "r",
  });
  await openQueue(1);
});
afterEach(closeQueue);

test("a report needs a text or a recording", () => {
  const draft = { ...report, recording: undefined };
  expect(isReady(draft)).toBe(false);
  expect(isReady({ ...draft, description: "Pothole" })).toBe(true);
  expect(isReady(report)).toBe(true);
});

test("the recording is sent with its language, and without an empty text", async () => {
  fetchMock.mockResolvedValue(reply(201, { issue: {} }));
  await sendReport(report);
  await sendReport({ ...report, recording: undefined, description: "Pothole" });
  expect(formOf(0).get("voice_language")).toBe("mr");
  expect(formOf(0).get("recording")).not.toBeNull();
  expect(formOf(0).has("description")).toBe(false);
  expect(formOf(1).has("recording")).toBe(false);
  expect(formOf(1).get("description")).toBe("Pothole");
});

test("asking for the text sends only the recording", async () => {
  fetchMock.mockResolvedValue(reply(200, { text: "मोठा खड्डा" }));
  expect(await writeOut(recording)).toBe("मोठा खड्डा");
  expect([...formOf(0).keys()].sort()).toEqual(["language", "recording"]);
});

test("without signal the recording waits with the photo, and then goes", async () => {
  fetchMock.mockRejectedValue(new Error("no signal"));
  const sent = submit(action, "Voice message", () => true, [photo], recording);
  await expect(sent).resolves.toEqual({ isSent: false });

  const [item] = await readItems(1);
  expect(item.recording).toEqual({ name: "recording.wav", language: "mr" });
  expect(storage.names().some((name) => name.startsWith("cache/"))).toBe(false);
  const draft = draftFrom("new-id", item);
  expect(draft.recording?.language).toBe("mr");
  expect(isQueued(draft.recording!.uri)).toBe(true);
  expect(isQueued(recording.uri)).toBe(false);

  fetchMock.mockResolvedValue(reply(201, { issue: { id: 5 } }));
  sendNow();
  await settle();
  expect(formOf(1).get("voice_language")).toBe("mr");
  expect(formOf(1).get("recording")).not.toBeNull();
  expect(storage.names()).toEqual([]);
});

test("a written text goes below what was typed", () => {
  expect(withWrittenText("", "two", 100)).toBe("two");
  expect(withWrittenText("one ", "two", 100)).toBe("one\ntwo");
  expect(withWrittenText("one", "two", 5)).toBe("one\nt");
});

test("the explanation says who listens and what to leave out", () => {
  const text = EXPLANATION.join(" ");
  expect(text).toMatch(/Officers and Admins/);
  expect(text).toMatch(/names or phone numbers/);
  expect(text).toMatch(/do not send the report/);
});

test("only a text that nobody has checked has a note", () => {
  for (const textState of ["CITIZEN", "OFFICER"] as const) {
    expect(voiceNote({ textState }, "CITIZEN")).toBeNull();
  }
  expect(voiceNote(null, "OFFICER")).toBeNull();
  expect(voiceNote({ textState: "UNCHECKED" }, "OFFICER")).toMatch(
    /may be wrong/,
  );
  expect(voiceNote({ textState: "WAITING" }, "CITIZEN")).toMatch(/later/);
});
