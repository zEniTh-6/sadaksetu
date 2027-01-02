import {
  sendProgress,
  sendRepair,
  type Evidence,
  type Job,
  type Submission,
} from "../src/api/jobs";
import { dueText, lastRejection, stageOf, workSteps } from "../src/jobs/job";
import { dayInCity, formatDate } from "../src/lib/dates";

const now = new Date("2027-01-22T06:00:00Z");

const job: Job = {
  issueId: 12,
  jobId: 4,
  reference: "SMKC-000012",
  status: "IN_PROGRESS",
  priority: "HIGH",
  priorityName: "High",
  description: "Deep pothole",
  reportedAt: "2027-01-18T06:00:00.000Z",
  latitude: 16.8524,
  longitude: 74.5815,
  photoUrl: "/contractor/jobs/12/photo",
  thumbnailUrl: "/contractor/jobs/12/thumbnail",
  instructions: null,
  reopening: null,
  startedAt: "2027-01-19T04:00:00.000Z",
  deadline: "2027-01-26",
  remainingDays: 3,
  isPaused: false,
  isOverdue: false,
  events: [],
  isMultiDay: true,
  hasPhotoToday: false,
  progressUpdates: [],
  submissions: [],
};

function submission(changes: Partial<Submission> = {}): Submission {
  return {
    id: 1,
    workDate: "2027-01-21",
    note: null,
    receivedAt: "2027-01-21T10:00:00.000Z",
    photos: [
      { id: 5, capturedAt: "", photoUrl: "/5", thumbnailUrl: "/5/thumbnail" },
    ],
    state: "SUBMITTED",
    decidedAt: null,
    decisionReason: null,
    isPartlyRepaired: false,
    sitePhotos: [],
    ...changes,
  };
}

const rejected = submission({
  state: "REJECTED",
  decidedAt: "2027-01-22T05:00:00.000Z",
  decisionReason: "The edge is loose",
});

describe("when a job is due", () => {
  test.each([
    [{}, "Due in 3 working days"],
    [{ remainingDays: 1 }, "Due in 1 working day"],
    [{ remainingDays: 0, deadline: "2027-01-22" }, "Due today"],
    [{ remainingDays: 0, deadline: "2027-01-24" }, "Due on 24 Jan 2027"],
    [{ remainingDays: 0, isOverdue: true }, "Overdue"],
    [{ remainingDays: -2, isOverdue: true }, "Overdue by 2 working days"],
    [{ isPaused: true }, "Deadline paused, 3 working days left"],
    [
      { isPaused: true, isOverdue: true, remainingDays: -1 },
      "Deadline paused, overdue",
    ],
  ])("%j", (changes, text) => {
    expect(dueText({ ...job, ...changes }, now)).toBe(text);
  });

  test("the day is the one in India", () => {
    expect(dayInCity(new Date("2027-01-22T18:29:00Z"))).toBe("2027-01-22");
    expect(dayInCity(new Date("2027-01-22T18:30:00Z"))).toBe("2027-01-23");
    expect(formatDate("2027-01-26")).toBe("26 Jan 2027");
  });
});

describe("the stage of a job", () => {
  test("follows the start and the last submission", () => {
    expect(stageOf({ ...job, startedAt: null })).toBe("toStart");
    expect(stageOf(job)).toBe("inProgress");
    expect(stageOf({ ...job, submissions: [submission()] })).toBe("waiting");
    expect(stageOf({ ...job, submissions: [rejected] })).toBe("inProgress");
  });

  test("a rejection counts until the next submission", () => {
    expect(lastRejection(job)).toBeUndefined();
    expect(lastRejection({ ...job, submissions: [rejected] })).toBe(rejected);
    expect(
      lastRejection({ ...job, submissions: [rejected, submission({ id: 2 })] }),
    ).toBeUndefined();
  });

  test("a job that was started by an earlier contractor can be started", () => {
    expect(stageOf({ ...job, status: "IN_PROGRESS", startedAt: null })).toBe(
      "toStart",
    );
  });
});

test("the timeline shows photos and decisions in order", () => {
  const steps = workSteps({
    ...job,
    submissions: [rejected],
    progressUpdates: [
      {
        ...submission(),
        note: "Old layer removed",
        receivedAt: "2027-01-20T10:00:00.000Z",
      },
    ],
  });

  expect(steps).toMatchObject([
    { title: "Work started" },
    {
      title: "Progress photo",
      text: "Old layer removed",
      photos: [{ path: "/5/thumbnail" }],
    },
    { title: "Repair photos sent" },
    { title: "Repair not accepted", text: "The edge is loose" },
  ]);
});

test("a repair that is partly done is not called rejected", () => {
  const sentBack = {
    ...rejected,
    isPartlyRepaired: true,
    sitePhotos: [
      { id: 8, capturedAt: "", photoUrl: "/8", thumbnailUrl: "/8/thumbnail" },
    ],
  };

  expect(workSteps({ ...job, submissions: [sentBack] }).at(-1)).toMatchObject({
    title: "Remaining work to finish",
    state: "done",
    text: "The edge is loose",
    photos: [{ path: "/8/thumbnail" }],
  });
});

describe("sending photos", () => {
  const fetchMock = jest.fn();
  const evidence: Evidence = {
    clientRequestId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    photos: [
      { uri: "file:///1.jpg", capturedAt: "2027-01-22T06:00:00.000Z" },
      { uri: "file:///2.jpg", capturedAt: "2027-01-22T06:01:00.000Z" },
    ],
    note: " Two layers ",
    phoneLocation: {
      state: "found",
      latitude: 16.8525,
      longitude: 74.5816,
      accuracyM: 8,
    },
  };

  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
  });

  test("a repair has every photo with its time, and one request id", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("Network request failed"))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ job }),
      });

    await expect(
      sendRepair({ issueId: 12, jobId: 4 }, evidence),
    ).rejects.toMatchObject({
      status: 0,
    });
    await sendRepair({ issueId: 12, jobId: 4 }, evidence);

    for (const [url, { body }] of fetchMock.mock.calls) {
      expect(url).toMatch(/\/contractor\/jobs\/12\/submissions$/);
      expect(body.get("client_request_id")).toBe(evidence.clientRequestId);
      expect(body.get("job_id")).toBe("4");
      expect(body.getAll("captured_at")).toEqual(
        evidence.photos.map(({ capturedAt }) => capturedAt),
      );
      expect(body.getAll("photos")).toHaveLength(2);
      expect(body.get("note")).toBe("Two layers");
      expect(body.get("device_accuracy_m")).toBe("8");
    }
  });

  test("a progress photo can go without a location", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ job }),
    });

    await sendProgress(
      { issueId: 12, jobId: 4 },
      {
        ...evidence,
        photos: evidence.photos.slice(0, 1),
        phoneLocation: { state: "denied" },
      },
    );

    const [url, { body }] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/contractor\/jobs\/12\/progress$/);
    expect(body.get("photo")).toBeInstanceOf(Blob);
    expect([...body.keys()].join()).not.toMatch(/device_(lat|lng|acc)/);
  });
});
