import { sendFeedback } from "../src/api/feedback";
import { saveRecheck, sendRecheckPhoto } from "../src/api/rechecks";
import {
  checkDraft,
  nextDisputeText,
  ownAnswerText,
  replyText,
} from "../src/feedback/feedback";

const sentAt = "2027-01-23T05:00:00.000Z";
const CLIENT_REQUEST_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";

test("not fixed needs a reason, and fixed does not", () => {
  expect(checkDraft({})).toEqual({ answer: expect.any(String) });
  expect(checkDraft({ answer: "NOT_FIXED" })).toEqual({
    reason: expect.any(String),
  });
  expect(checkDraft({ answer: "NOT_FIXED", reason: "WRONG_PLACE" })).toEqual(
    {},
  );
  expect(checkDraft({ answer: "YES_FIXED" })).toEqual({});
});

test("the own answer is shown, and silence is not shown as fixed", () => {
  expect(ownAnswerText({ answer: null })).toBeUndefined();
  expect(
    ownAnswerText({
      answer: {
        answer: "NOT_FIXED",
        reason: "BROKE_AGAIN",
        sentAt,
        hasPhoto: true,
      },
    }),
  ).toMatch(/^Not fixed: Repair broke again, with a photo\. Sent 23 Jan 2027/);
  expect(
    ownAnswerText({
      answer: { answer: "NO_RESPONSE", reason: null, sentAt, hasPhoto: false },
    }),
  ).toBe("You gave no answer.");
});

test("after a dismissal the person reads what another answer does", () => {
  const next = (nextDispute: "ALWAYS" | "IF_CHANGED" | "NEVER") =>
    nextDisputeText({ hasOpenDispute: false, nextDispute });
  expect(next("ALWAYS")).toBeUndefined();
  expect(next("IF_CHANGED")).toMatch(/another reason or add a new photo/);
  expect(next("NEVER")).toMatch(/send a new report/);
  expect(
    nextDisputeText({ hasOpenDispute: true, nextDispute: "NEVER" }),
  ).toBeUndefined();
  expect(
    replyText({ type: "DISMISSED", reason: "It is level", sentAt }).message,
  ).toBe(
    "It is level\n\nIf the pothole comes back, you can send a new report.",
  );
});

describe("sending", () => {
  const fetchMock = jest.fn();
  const photo = { uri: "file:///1.jpg", capturedAt: sentAt };
  const phoneLocation = {
    state: "found" as const,
    latitude: 16.8525,
    longitude: 74.5816,
    accuracyM: 8,
  };

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({}),
    });
    global.fetch = fetchMock;
  });

  test("an answer without a photo has no location", async () => {
    await sendFeedback(12, {
      clientRequestId: CLIENT_REQUEST_ID,
      answer: "YES_FIXED",
      phoneLocation: { state: "unavailable" },
    });
    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/issues\/12\/feedback$/);
    expect([...body.keys()].sort()).toEqual([
      "answer",
      "client_request_id",
      "device_time",
    ]);
  });

  test("a new photo has its time and place", async () => {
    await sendFeedback(12, {
      clientRequestId: CLIENT_REQUEST_ID,
      answer: "NOT_FIXED",
      reason: "STILL_THERE",
      photo,
      phoneLocation,
    });
    const [, { body }] = fetchMock.mock.calls[0];
    expect(body.get("reason")).toBe("STILL_THERE");
    expect(body.get("captured_at")).toBe(sentAt);
    expect(body.get("device_lat")).toBe("16.8525");
    expect(body.has("photo")).toBe(true);
  });

  test("a check of a disputed repair goes to its own address", async () => {
    await sendRecheckPhoto(5, {
      clientRequestId: CLIENT_REQUEST_ID,
      photos: [photo],
      note: "",
      phoneLocation,
    });
    await saveRecheck(
      5,
      { finding: "REPAIRED", notes: "Level" },
      CLIENT_REQUEST_ID,
    );
    const [[photoUrl], [findingUrl, { body }]] = fetchMock.mock.calls;
    expect(photoUrl).toMatch(/\/officer\/reinspections\/5\/photos$/);
    expect(findingUrl).toMatch(/\/officer\/reinspections\/5\/finding$/);
    expect(JSON.parse(body)).toEqual({
      finding: "REPAIRED",
      notes: "Level",
      clientRequestId: CLIENT_REQUEST_ID,
    });
  });
});
