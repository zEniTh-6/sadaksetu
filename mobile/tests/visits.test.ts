import {
  saveFinding,
  sendSitePhoto,
  type OpenSubmission,
  type Visit,
} from "../src/api/visits";
import {
  differsFromEarlier,
  openVisit,
  readDraft,
  type FindingDraft,
} from "../src/visits/visit";

const draft: FindingDraft = {
  finding: "REPAIRED",
  notes: " Sealed ",
  differenceReason: "",
};

function visit(changes: Partial<Visit> = {}): Visit {
  return {
    id: 3,
    officer: "Sunita Patil",
    isOwn: true,
    finding: null,
    flags: [],
    isFarAway: false,
    isLocationMissing: false,
    finishedAt: null,
    photos: [],
    ...changes,
  };
}

const earlier = visit({
  id: 2,
  isOwn: false,
  finding: "NOT_REPAIRED",
  finishedAt: "2027-01-22T05:00:00.000Z",
});

test("only the own visit without a finding is open", () => {
  const submission = {
    visits: [visit({ id: 1, isOwn: false }), earlier, visit()],
  } as OpenSubmission;

  expect(openVisit(submission)?.id).toBe(3);
  expect(openVisit({ ...submission, visits: [earlier] })).toBeUndefined();
});

describe("a finding", () => {
  test("is sent with its notes", () => {
    expect(readDraft(draft, [visit()])).toEqual({
      finding: {
        finding: "REPAIRED",
        notes: "Sealed",
        differenceReason: "",
      },
    });
  });

  test("needs a choice", () => {
    expect(readDraft({ ...draft, finding: undefined }, [])).toEqual({
      errors: { finding: expect.any(String) },
    });
  });

  test("that differs from an earlier visit needs a reason", () => {
    expect(differsFromEarlier("REPAIRED", [earlier])).toBe(true);
    expect(differsFromEarlier("NOT_REPAIRED", [earlier])).toBe(false);
    expect(readDraft(draft, [earlier])).toEqual({
      errors: { differenceReason: expect.any(String) },
    });
    expect(
      readDraft({ ...draft, differenceReason: "Done today" }, [earlier]),
    ).toMatchObject({ finding: { differenceReason: "Done today" } });
  });
});

describe("sending", () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({}),
    });
    global.fetch = fetchMock;
  });

  test("a site photo has its time and the place of the phone, and no note", async () => {
    await sendSitePhoto("7", {
      clientRequestId: "0f8fad5b-d9cb-469f-a165-70867728950e",
      photos: [
        { uri: "file:///1.jpg", capturedAt: "2027-01-22T06:00:00.000Z" },
      ],
      note: "",
      phoneLocation: {
        state: "found",
        latitude: 16.8525,
        longitude: 74.5816,
        accuracyM: 8,
      },
    });

    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/officer\/submissions\/7\/photos$/);
    expect([...body.keys()].sort()).toEqual([
      "captured_at",
      "client_request_id",
      "device_accuracy_m",
      "device_lat",
      "device_lng",
      "device_time",
      "photo",
    ]);
  });

  test("a finding goes to its visit", async () => {
    const finding = {
      finding: "REPAIRED" as const,
      notes: "",
      differenceReason: "",
    };

    await saveFinding(3, finding);

    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/officer\/visits\/3\/finding$/);
    expect(JSON.parse(body)).toEqual(finding);
  });
});
