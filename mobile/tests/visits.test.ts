import {
  saveFinding,
  sendSitePhoto,
  type OpenSubmission,
  type Visit,
} from "../src/api/visits";
import {
  readCheckDraft,
  SIZES,
  type CheckDraft,
} from "../src/visits/siteCheck";
import {
  decisionText,
  differsFromEarlier,
  isToVisit,
  openVisit,
  readDraft,
  visitState,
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
    revisitOf: null,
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

  expect(openVisit(submission, null)?.id).toBe(3);
  expect(openVisit({ ...submission, visits: [earlier] }, null)).toBeUndefined();
});

test("a repair is to visit until an Officer has saved a finding", () => {
  const waitingSince = "2027-01-22T05:00:00.000Z";
  const toVisit = {
    waitingFor: "VISIT",
    ownVisit: "NONE",
    waitingSince,
  } as const;
  const visited = { ...toVisit, waitingFor: "DECISION" } as const;

  expect(isToVisit(toVisit)).toBe(true);
  expect(isToVisit(visited)).toBe(false);
  expect(isToVisit({ ...visited, ownVisit: "STARTED" })).toBe(true);
  expect(visitState(toVisit)).toMatch(/^Waiting for a visit since 22 Jan 2027/);
  expect(visitState(visited)).toMatch(/^Waiting for the Admin since 22 Jan/);
});

test("the Officer reads whether a repair was rejected or sent back", () => {
  expect(
    decisionText({ state: "REJECTED", decidedFinding: "PARTLY_REPAIRED" }),
  ).toMatch(/sent back to finish/);
  expect(
    decisionText({ state: "REJECTED", decidedFinding: "NOT_REPAIRED" }),
  ).toMatch(/rejected/);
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
    await sendSitePhoto(
      { submissionId: 7, revisitId: null },
      {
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
      },
    );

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

  test("a finding goes to its repair", async () => {
    const finding = {
      finding: "REPAIRED" as const,
      notes: "",
      differenceReason: "",
    };

    await saveFinding({ submissionId: 7, revisitId: null, finding }, "an-id");

    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/officer\/submissions\/7\/finding$/);
    expect(JSON.parse(body)).toEqual({
      ...finding,
      revisitId: null,
      clientRequestId: "an-id",
    });
  });
});

describe("the finding of a site check", () => {
  test.each([
    [{ notes: "" }, { finding: expect.any(String) }],
    [{ finding: "CONFIRMED", notes: "" }, { size: expect.any(String) }],
    [{ finding: "NOT_FOUND", notes: " " }, { notes: "Write where you looked" }],
  ] as [CheckDraft, object][])("%j is not complete", (incomplete, errors) => {
    expect(readCheckDraft(incomplete)).toEqual({ errors });
  });

  test("has a size only for a problem that was found", () => {
    expect(
      readCheckDraft({ finding: "CONFIRMED", size: "LARGE", notes: " " }),
    ).toEqual({ finding: { finding: "CONFIRMED", size: "LARGE", notes: "" } });
    expect(
      readCheckDraft({ finding: "NOT_FOUND", size: "LARGE", notes: "Here" }),
    ).toEqual({ finding: { finding: "NOT_FOUND", notes: "Here" } });
  });

  test("says what each size means", () => {
    expect(Object.values(SIZES).map(({ meaning }) => meaning)).toEqual([
      "under 30 cm across",
      "30 cm to 1 m across",
      "over 1 m across",
    ]);
  });
});
