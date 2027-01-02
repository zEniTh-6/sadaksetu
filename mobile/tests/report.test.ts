import { ApiError } from "../src/api/client";
import {
  addDetails,
  keepPhoto,
  sendNewPhoto,
  sendReport,
} from "../src/api/issues";
import {
  isReady,
  phoneLocationText,
  startDraft,
  withPhoneLocation,
  type ReadyReport,
} from "../src/report/draft";
import { sizeToFit } from "../src/report/preparePhoto";
import { photoDoubtText } from "../src/report/photoDoubtText";
import { explainReportError } from "../src/report/problems";

const pin = { latitude: 16.8524, longitude: 74.5815 };
const found = {
  state: "found" as const,
  latitude: 16.8525,
  longitude: 74.5816,
  accuracyM: 14.2,
};
const report: ReadyReport = {
  ...startDraft("0f8fad5b-d9cb-469f-a165-70867728950e"),
  photo: { uri: "file:///photo.jpg", capturedAt: "2027-01-05T06:30:00.000Z" },
  pin,
  phoneLocation: found,
  description: "  Deep pothole ",
};

describe("sending a report", () => {
  const fetchMock = jest.fn();
  const sentForm = (call: number): FormData =>
    fetchMock.mock.calls[call][1].body;

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  test("uses the same request id when it is tried again", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ issue: { reference: "SMKC-000012" } }),
      });

    await expect(sendReport(report)).rejects.toMatchObject({ status: 0 });
    await expect(sendReport(report)).resolves.toEqual({
      reference: "SMKC-000012",
    });

    expect(sentForm(0).get("client_request_id")).toBe(report.clientRequestId);
    expect(sentForm(1).get("client_request_id")).toBe(report.clientRequestId);
  });

  test("a new photo goes to the same report, also when it is tried again", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({}) });
    const evidence = {
      clientRequestId: report.clientRequestId,
      photos: [report.photo],
      note: "",
      phoneLocation: found,
    };

    await expect(sendNewPhoto("12", evidence)).rejects.toMatchObject({
      status: 0,
    });
    await sendNewPhoto("12", evidence);

    expect(fetchMock.mock.calls[1][0]).toMatch(/\/issues\/12\/photo$/);
    const fields = [0, 1].map((call) => Object.fromEntries(sentForm(call)));
    expect(fields[1]).toMatchObject({
      client_request_id: report.clientRequestId,
      captured_at: report.photo.capturedAt,
      device_lat: "16.8525",
    });
    expect(fields[0].client_request_id).toBe(fields[1].client_request_id);
    expect(fields[1]).not.toHaveProperty("note");
  });

  test("Submit anyway only confirms the report", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({}),
    });

    await keepPhoto(12);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, { method }] = fetchMock.mock.calls[0];
    expect([method, url]).toEqual([
      "POST",
      expect.stringMatching(/\/issues\/12\/keep-photo$/),
    ]);
  });

  test("sends the pin, the phone location and the times", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    await sendReport(report).catch(() => undefined);

    const fields = Object.fromEntries(sentForm(0).entries());
    expect(fields).toMatchObject({
      description: "Deep pothole",
      lat: "16.8524",
      lng: "74.5815",
      device_lat: "16.8525",
      device_lng: "74.5816",
      device_accuracy_m: "14.2",
      captured_at: "2027-01-05T06:30:00.000Z",
      device_time: expect.stringMatching(/Z$/),
    });
    expect(fields.photo).toBeInstanceOf(Blob);
  });

  test("leaves out a phone location that is not known", async () => {
    fetchMock.mockRejectedValue(new TypeError("Network request failed"));

    await sendReport({ ...report, phoneLocation: { state: "denied" } }).catch(
      () => undefined,
    );

    expect([...sentForm(0).keys()].join()).not.toMatch(/device_(lat|lng|acc)/);
  });
});

describe("the draft", () => {
  test("starts the pin at the phone", () => {
    expect(withPhoneLocation(startDraft("id"), found).pin).toEqual({
      latitude: found.latitude,
      longitude: found.longitude,
    });
  });

  test("keeps a pin that the person has placed", () => {
    const draft = withPhoneLocation({ ...startDraft("id"), pin }, found);

    expect(draft.pin).toEqual(pin);
    expect(draft.phoneLocation).toEqual(found);
  });

  test("can be sent without a phone location", () => {
    expect(isReady({ ...report, phoneLocation: { state: "denied" } })).toBe(
      true,
    );
  });

  test.each([
    ["photo", { photo: undefined }],
    ["pin", { pin: undefined }],
    ["description", { description: "  " }],
  ])("cannot be sent without a %s", (_, change) => {
    expect(isReady({ ...report, ...change })).toBe(false);
  });

  test("says how accurate the phone location is", () => {
    expect(phoneLocationText(found)).toBe(
      "Your phone location: accurate to 15 m",
    );
    expect(phoneLocationText({ state: "denied" })).toMatch(
      /still place the pin/,
    );
  });
});

describe("a report that was refused", () => {
  test.each([
    [400, "OUTSIDE_CITY", /outside the city/, "location"],
    [413, "PHOTO_TOO_LARGE", /too large/, "photo"],
    [400, "PHOTO_INVALID", /could not be used/, "photo"],
    [429, "TOO_MANY_REPORTS", /Too many reports/, undefined],
  ] as const)("%i %s", (status, code, title, step) => {
    const problem = explainReportError(new ApiError(status, "Reason.", code));

    expect(problem.title).toMatch(title);
    expect(problem.fixAt?.step).toBe(step);
  });

  test("shows the message of any other error of the API", () => {
    expect(explainReportError(new ApiError(400, "Not valid."))).toEqual({
      title: "The report was not sent",
      message: "Not valid.",
    });
  });
});

test("makes only large photos smaller, along the longest side", () => {
  expect(sizeToFit(4000, 3000)).toEqual({ width: 1600 });
  expect(sizeToFit(3000, 4000)).toEqual({ height: 1600 });
  expect(sizeToFit(1600, 1200)).toBeUndefined();
});

test("the question about a photo says why, and that the report is saved", () => {
  const { message } = photoDoubtText({ reason: "PERSON", isConfirmed: false });
  expect(message).toMatch(/looks like a person\. It can be wrong/);
  expect(message).toMatch(/Your report is saved/);
  expect(photoDoubtText({ reason: "INDOOR", isConfirmed: true })).toEqual(
    expect.objectContaining({ title: "You confirmed this photo" }),
  );
});

test("added details name the question, and can go without a photo", async () => {
  const fetchMock = jest.fn().mockResolvedValue({
    ok: true,
    status: 201,
    json: async () => ({}),
  });
  global.fetch = fetchMock;
  const details = {
    clientRequestId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    details: " Behind the tea stall ",
    phoneLocation: { state: "unavailable" as const },
  };

  await addDetails("12", { ...details, question: "4" });
  await addDetails("12", {
    ...details,
    photo: { uri: "file:///1.jpg", capturedAt: "2027-01-22T06:00:00.000Z" },
  });

  const [[url, first], [, second]] = fetchMock.mock.calls;
  expect(url).toMatch(/\/issues\/12\/details$/);
  expect(first.body.get("info_request_id")).toBe("4");
  expect(first.body.get("details")).toBe("Behind the tea stall");
  expect(first.body.has("photo")).toBe(false);
  expect(second.body.has("info_request_id")).toBe(false);
  expect(second.body.has("photo")).toBe(true);
});
