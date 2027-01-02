import type { Job } from "../src/api/jobs";
import { ApiError } from "../src/api/client";
import { withQueued } from "../src/jobs/job";
import { NotSavedError } from "../src/lib/notSaved";
import { isOutsideCity } from "../src/lib/geo";
import { savedPhotoUri, savePhotos } from "../src/lib/savedPhotos";
import type { Action } from "../src/offline/actions";
import {
  closeQueue,
  deleteItem,
  openQueue,
  sendNow,
  submit,
  tryAgain,
} from "../src/offline/queue";
import { findOwners, readItems } from "../src/offline/queueFiles";
import { ownerText, queueText } from "../src/offline/queueText";
import { findSameProblem, nearestOf } from "../src/offline/refresh";
import { saveCopy } from "../src/lib/savedCopy";
import { draftFrom } from "../src/report/draft";
import {
  clearSession,
  currentSession,
  saveSession,
  type Role,
} from "../src/session/session";
import { openVisit, queuedVisit, readDraft } from "../src/visits/visit";
import type { OpenSubmission } from "../src/api/visits";
import { storage } from "./fakeFiles";

const fetchMock = jest.fn();
const photo = {
  uri: "camera/1.jpg",
  capturedAt: "2027-01-05T06:30:00.000Z",
};
const phoneLocation = { state: "denied" as const };
const pin = { latitude: 16.8524, longitude: 74.5815 };
const report: Action = {
  type: "REPORT",
  report: { description: "Deep pothole", pin, phoneLocation },
};
const start: Action = {
  type: "START",
  issueId: 12,
  jobId: 4,
  startedAt: "2027-01-05T05:00:00.000Z",
};
const evidence = { note: "", phoneLocation };
const progress: Action = {
  type: "PROGRESS",
  issueId: 12,
  jobId: 4,
  evidence,
};
const sitePhoto: Action = {
  type: "SITE_PHOTO",
  issueId: 12,
  submissionId: 7,
  revisitId: 3,
  evidence,
};
const finding: Action = {
  type: "FINDING",
  issueId: 12,
  submissionId: 7,
  revisitId: 3,
  finding: { finding: "REPAIRED", notes: "", differenceReason: "" },
};

const signIn = (id = 1, role: Role = "CITIZEN", phone = "9876543210") =>
  saveSession({
    user: { id, role, fullName: "Test", phone },
    accessToken: "a",
    refreshToken: `r${id}`,
  });

const reply = (status: number, body: object = {}, retryAfter?: number) => ({
  ok: status < 400,
  status,
  headers: { get: () => retryAfter ?? null },
  json: async () => body,
});
const refusal = (message: string, code?: string, status = 409) =>
  reply(status, { error: { message, code } });
const noSignal = () => Promise.reject(new TypeError("Network request failed"));

const pathOf = (call: unknown[]) =>
  new URL(call[0] as string).pathname.replace(/^\//, "");
const paths = () => fetchMock.mock.calls.map(pathOf);
const bodyOf = (call: number): FormData => fetchMock.mock.calls[call][1].body;
const waiting = () => readItems(1);
const pass = (seconds: number) => jest.advanceTimersByTimeAsync(seconds * 1000);

// Answers of submit need the timers to go on.
async function send(
  action: Action,
  about: string,
  photos: (typeof photo)[] = [],
  isOpen = () => true,
) {
  const result = submit(action, about, isOpen, photos).then(
    (sent) => ({ sent, error: undefined }),
    (error: unknown) => ({ sent: undefined, error }),
  );
  await pass(1);
  return result;
}

beforeEach(async () => {
  jest.useFakeTimers();
  storage.reset();
  fetchMock.mockReset();
  global.fetch = fetchMock;
  storage.put(photo.uri);
  await signIn();
  await openQueue(1);
});
afterEach(() => {
  closeQueue();
  jest.useRealTimers();
});

describe("without signal", () => {
  beforeEach(() => fetchMock.mockImplementation(noSignal));

  test("a report is on the phone with its photo, and is sent later", async () => {
    const { sent } = await send(report, "Deep pothole", [photo]);

    expect(sent).toEqual({ isSent: false });
    const [item] = await waiting();
    expect(item).toMatchObject({
      action: report,
      photos: [{ name: "0.jpg", capturedAt: photo.capturedAt }],
    });
    expect(storage.names()).toEqual([
      `document/queue/1/${item.id}/0.jpg`,
      `document/queue/1/${item.id}/item.json`,
    ]);

    fetchMock.mockResolvedValue(reply(201, { issue: { id: 5 } }));
    sendNow();
    await pass(1);

    expect(await waiting()).toEqual([]);
    expect(storage.names()).toEqual([]);
    expect(bodyOf(0).get("client_request_id")).toBe(item.id);
    expect(bodyOf(1).get("client_request_id")).toBe(item.id);
    expect(bodyOf(1).get("captured_at")).toBe(photo.capturedAt);
    expect(bodyOf(1).get("device_time")).toMatch(/Z$/);
  });

  test("it is still there after the app was closed", async () => {
    await send(report, "Deep pothole", [photo]);
    closeQueue();
    fetchMock.mockReset().mockResolvedValue(reply(201, { issue: {} }));

    await openQueue(1);
    await pass(1);

    expect(paths()).toEqual(["issues"]);
    expect(await waiting()).toEqual([]);
  });

  test("the tries get rarer, and a connection starts them again", async () => {
    await send(report, "Deep pothole", [photo]);
    const triesIn = async (seconds: number) => {
      fetchMock.mockClear();
      await pass(seconds);
      return fetchMock.mock.calls.length;
    };

    expect(await triesIn(31)).toBe(1);
    expect(await triesIn(31)).toBe(0);
    expect(await triesIn(31)).toBe(1);
    expect(await triesIn(100)).toBe(0);
    await pass(3600);
    expect(await triesIn(29 * 60)).toBeLessThanOrEqual(1);

    fetchMock.mockClear();
    sendNow();
    await pass(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("nobody is signed out, and everything stays", async () => {
    await send(report, "Deep pothole", [photo]);
    await pass(7200);
    expect(currentSession()?.user.id).toBe(1);
    expect(await waiting()).toHaveLength(1);
  });
});

describe("what the server says", () => {
  test("a refusal while the person looks is shown there, and nothing waits", async () => {
    fetchMock.mockResolvedValue(
      refusal("Outside the city", "OUTSIDE_CITY", 400),
    );

    const { error } = await send(report, "Deep pothole", [photo]);

    expect(error).toMatchObject({ code: "OUTSIDE_CITY" });
    expect(await waiting()).toEqual([]);
    // For another try from the same screen.
    expect(storage.names()).toEqual([photo.uri]);
  });

  test("a later refusal stays with its reason until the person deletes it", async () => {
    fetchMock.mockImplementation(noSignal);
    await send(progress, "SMKC-000012", [photo]);
    fetchMock.mockResolvedValue(
      refusal("This job is no longer yours.", "ISSUE_CHANGED"),
    );

    sendNow();
    await pass(3600);

    const [item] = await waiting();
    expect(item.refusal).toEqual({
      message: "This job is no longer yours.",
      code: "ISSUE_CHANGED",
    });
    expect(queueText([item])).toBe("1 not accepted");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockResolvedValue(reply(201));
    await tryAgain(item);
    await pass(1);
    expect(await waiting()).toEqual([]);
  });

  test("a refusal stays with its reason if the person has left the form", async () => {
    fetchMock.mockResolvedValue(
      refusal("This repair is already approved.", "ISSUE_CHANGED"),
    );

    const { error } = await send(progress, "SMKC-000012", [photo], () => false);

    expect(error).toBeUndefined();
    const [item] = await waiting();
    expect(item.refusal?.message).toBe("This repair is already approved.");
    expect(item.photos).toHaveLength(1);
    expect(queueText([item])).toBe("1 not accepted");
  });

  test("an error of the server is tried again and holds up nothing else", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url.endsWith("/issues") ? reply(500) : reply(201),
    );

    const first = await send(report, "Deep pothole", [photo]);
    storage.put(photo.uri);
    const second = await send(sitePhoto, "SMKC-000012", [photo]);

    expect(first.sent).toEqual({ isSent: false });
    expect(second.sent).toMatchObject({ isSent: true });
    expect((await waiting()).map(({ refusal }) => refusal)).toEqual([
      undefined,
    ]);
  });

  test("the hourly limit is not a refusal, and its wait time counts", async () => {
    fetchMock.mockResolvedValue(
      reply(429, { error: { message: "Too many" } }, 600),
    );
    const { sent } = await send(report, "Deep pothole", [photo]);
    expect(sent).toEqual({ isSent: false });

    // Also when the person asks for it, and when the app is opened again.
    sendNow();
    await pass(590);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockResolvedValue(reply(201, { issue: {} }));
    await pass(20);
    expect(await waiting()).toEqual([]);
  });

  test("an ended login keeps everything for the same person", async () => {
    fetchMock.mockResolvedValue(reply(401));
    await send(report, "Deep pothole", [photo]);

    expect(currentSession()).toBeNull();
    closeQueue();
    const [item] = await waiting();
    expect(item.refusal).toBeUndefined();
    const [owner] = await findOwners();
    expect(ownerText(owner)).toBe(
      "1 item is still on this phone. Sign in with the number ending in 3210 to send it.",
    );

    fetchMock.mockReset().mockResolvedValue(reply(201, { issue: {} }));
    await signIn(2, "CITIZEN", "9876543211");
    await openQueue(2);
    await pass(60);
    expect(fetchMock).not.toHaveBeenCalled();
    closeQueue();

    await signIn(1);
    await openQueue(1);
    await pass(1);
    expect(paths()).toEqual(["issues"]);
    expect(await findOwners()).toEqual([]);
  });

  test("a disabled account is not a refusal of the item", async () => {
    fetchMock.mockResolvedValue(refusal("Disabled", "ACCOUNT_DISABLED", 403));
    await send(report, "Deep pothole", [photo]);
    expect((await waiting())[0].refusal).toBeUndefined();
  });
});

describe("a start of work without signal", () => {
  async function queueWork() {
    fetchMock.mockImplementation(noSignal);
    await send(start, "SMKC-000012");
    await send(progress, "SMKC-000012", [photo]);
    fetchMock.mockReset();
  }

  test("goes first, and the photos follow when it is accepted", async () => {
    await queueWork();
    fetchMock.mockResolvedValue(reply(200));

    sendNow();
    await pass(1);

    expect(paths()).toEqual([
      "contractor/jobs/12/start",
      "contractor/jobs/12/progress",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      jobId: 4,
      startedAt: "2027-01-05T05:00:00.000Z",
      deviceTime: expect.any(String),
    });
    expect(bodyOf(1).get("job_id")).toBe("4");
  });

  test("holds the photos back while it cannot be sent", async () => {
    await queueWork();
    fetchMock.mockResolvedValue(reply(500));
    sendNow();
    await pass(1);
    expect(paths()).toEqual(["contractor/jobs/12/start"]);
    expect(await waiting()).toHaveLength(2);
  });

  test("when it is refused, the photos are not sent and say why", async () => {
    await queueWork();
    fetchMock.mockResolvedValue(
      refusal("This job is no longer yours.", "ISSUE_CHANGED"),
    );

    sendNow();
    await pass(3600);

    expect(paths()).toEqual(["contractor/jobs/12/start"]);
    expect((await waiting()).map(({ refusal }) => refusal?.message)).toEqual([
      "This job is no longer yours.",
      "This job is no longer yours.",
    ]);
  });

  test("the job already takes photos on the phone", async () => {
    await queueWork();
    const job = {
      jobId: 4,
      startedAt: null,
      remainingDays: 5,
      isMultiDay: false,
      submissions: [],
    } as unknown as Job;
    const queued = withQueued(job, await waiting());
    expect(queued).toMatchObject({
      isStartWaiting: true,
      isRepairWaiting: false,
      job: { startedAt: "2027-01-05T05:00:00.000Z", isMultiDay: true },
    });
    const other = withQueued({ ...job, jobId: 5 }, await waiting());
    expect(other.job.startedAt).toBeNull();
  });
});

describe("a visit without signal", () => {
  test("sends the photo before the finding, for the same request", async () => {
    fetchMock.mockImplementation(noSignal);
    await send(sitePhoto, "SMKC-000012", [photo]);
    await send(finding, "SMKC-000012");
    const items = await waiting();
    expect(queuedVisit(items, () => true)).toMatchObject({
      photos: [{ capturedAt: photo.capturedAt }],
      hasFinding: true,
    });
    fetchMock.mockReset().mockResolvedValue(reply(200));

    sendNow();
    await pass(1);

    expect(paths()).toEqual([
      "officer/submissions/7/photos",
      "officer/submissions/7/finding",
    ]);
    expect(bodyOf(0).get("revisit_id")).toBe("3");
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toMatchObject({
      revisitId: 3,
      clientRequestId: items[1].id,
      finding: "REPAIRED",
    });
  });

  test("an older visit is not the one for the new request", () => {
    const submission = {
      visits: [{ id: 5, isOwn: true, finishedAt: null, revisitOf: null }],
    } as unknown as OpenSubmission;
    expect(openVisit(submission, 3)).toBeUndefined();
    expect(openVisit(submission, null)?.id).toBe(5);
  });

  test("a reason can be given without knowing the other visits", () => {
    const draft = {
      finding: "REPAIRED" as const,
      notes: "",
      differenceReason: " It was finished today ",
    };
    expect(readDraft(draft, [], false)).toMatchObject({
      finding: { differenceReason: "It was finished today" },
    });
    expect(readDraft(draft, [])).toMatchObject({
      finding: { differenceReason: "" },
    });
  });
});

describe("a site check without signal", () => {
  const checkPhoto: Action = { type: "CHECK_PHOTO", siteCheckId: 8, evidence };
  const checkFinding: Action = {
    type: "CHECK_FINDING",
    siteCheckId: 8,
    finding: { finding: "NOT_FOUND", notes: "Both sides" },
  };

  async function queueCheck() {
    fetchMock.mockImplementation(noSignal);
    await send(checkPhoto, "SMKC-000012", [photo]);
    await send(checkFinding, "SMKC-000012");
    fetchMock.mockReset();
  }

  test("sends the photo before the finding, which names its check", async () => {
    await queueCheck();
    const items = await waiting();
    fetchMock.mockResolvedValue(reply(200));
    sendNow();
    await pass(1);
    expect(paths()).toEqual([
      "officer/site-checks/8/photos",
      "officer/site-checks/8/finding",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({
      finding: "NOT_FOUND",
      notes: "Both sides",
      clientRequestId: items[1].id,
    });
  });

  test("shows why a cancelled check is refused", async () => {
    await queueCheck();
    const message =
      "This site check is no longer needed. The report was accepted.";
    fetchMock.mockResolvedValue(refusal(message, "ISSUE_CHANGED"));
    sendNow();
    await pass(1);
    expect((await waiting()).map(({ refusal }) => refusal?.message)).toEqual([
      message,
      message,
    ]);
  });
});

describe("I face this too, without signal", () => {
  const support: Action = {
    type: "SUPPORT",
    issueId: 9,
    report: { description: "Deep pothole", pin, phoneLocation },
  };

  test("keeps the own report until the server has accepted it", async () => {
    fetchMock.mockImplementation(noSignal);
    await send(support, "Deep pothole", [photo]);
    expect((await waiting())[0].photos).toHaveLength(1);

    fetchMock.mockResolvedValue(reply(201, { issueId: 2 }));
    sendNow();
    await pass(1);
    expect(paths()[1]).toBe("issues/9/support");
    expect(storage.names()).toEqual([]);
  });

  test("becomes a new report when the other one is closed", async () => {
    fetchMock.mockImplementation(noSignal);
    await send(support, "Deep pothole", [photo]);
    fetchMock.mockResolvedValue(
      refusal("SMKC has closed this report.", "ISSUE_CLOSED"),
    );
    sendNow();
    await pass(1);

    const [item] = await waiting();
    expect(item.refusal?.message).toBe("SMKC has closed this report.");
    const draft = draftFrom("new-id", item);
    expect(draft).toMatchObject({
      clientRequestId: "new-id",
      description: "Deep pothole",
      pin,
      photo: { capturedAt: photo.capturedAt },
      replaces: item.id,
    });
    fetchMock.mockResolvedValue(reply(201, { issue: { id: 10 } }));
    await send(report, "Deep pothole", [draft.photo!]);
    deleteItem(item);
    expect(paths().at(-1)).toBe("issues");
    expect(storage.names()).toEqual([]);
  });
});

describe("a full phone", () => {
  test.each([
    ["the photo", 0],
    ["the details", 1],
  ])("says that it was not saved if %s did not fit", async (_part, space) => {
    fetchMock.mockImplementation(noSignal);
    storage.space = space;

    const { error } = await send(report, "Deep pothole", [photo]);

    expect(error).toBeInstanceOf(NotSavedError);
    expect((error as Error).message).toMatch(/not saved.*space/);
    expect(await waiting()).toEqual([]);
    expect(storage.names()).toEqual([photo.uri]);
  });

  test("still sends when there is a connection", async () => {
    storage.space = 0;
    fetchMock.mockResolvedValue(reply(201, { issue: { id: 5 } }));
    const { sent } = await send(report, "Deep pothole", [photo]);
    expect(sent).toMatchObject({ isSent: true, answer: { id: 5 } });
  });

  test("half an item from a crash is removed", async () => {
    storage.put("document/queue/1/broken/0.jpg");
    expect(await waiting()).toEqual([]);
    expect(storage.names()).toEqual([photo.uri]);
  });
});

describe("saved copies", () => {
  const place = (id: number, metres: number) => ({
    id,
    latitude: pin.latitude + metres / 111_195,
    longitude: pin.longitude,
    status: "ACKNOWLEDGED" as const,
    isOwn: false,
    createdAt: "2027-01-01T00:00:00.000Z",
  });
  const places = {
    radiusM: 50,
    issues: [place(1, 49), place(2, 10), place(3, 60)],
  };

  test("the same problem is looked up in the saved list", async () => {
    await saveCopy("places", places);
    fetchMock.mockImplementation(noSignal);

    const found = await findSameProblem(pin);

    expect(found.savedAt).toEqual(expect.any(String));
    expect(found.data).toEqual(nearestOf(places, pin));
    expect(found.data.map(({ id, photoUrl }) => [id, photoUrl])).toEqual([
      [2, null],
      [1, null],
    ]);
    fetchMock.mockResolvedValue(reply(500));
    await expect(findSameProblem(pin)).rejects.toBeInstanceOf(ApiError);
  });

  test("a place outside the city is noticed on the phone", () => {
    const city = {
      marginM: 500,
      outline: [
        [74.5, 16.8],
        [74.7, 16.8],
        [74.7, 16.9],
        [74.5, 16.9],
        [74.5, 16.8],
      ] as [number, number][],
    };
    const at = (latitude: number, longitude = 74.6) => ({
      latitude,
      longitude,
    });
    expect(isOutsideCity(at(16.85), city)).toBe(false);
    expect(isOutsideCity(at(16.9 + 400 / 111_195), city)).toBe(false);
    expect(isOutsideCity(at(16.9 + 600 / 111_195), city)).toBe(true);
    expect(isOutsideCity(at(16.85, 75), city)).toBe(true);
  });

  test("photos are kept for the own jobs only, and until signing out", async () => {
    fetchMock.mockResolvedValue(reply(200));
    await savePhotos(["/contractor/jobs/1/photo", "/contractor/jobs/2/photo"]);
    expect(savedPhotoUri("/contractor/jobs/1/photo")).toBeDefined();

    await savePhotos(["/contractor/jobs/2/photo"]);
    expect(savedPhotoUri("/contractor/jobs/1/photo")).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await clearSession();
    expect(savedPhotoUri("/contractor/jobs/2/photo")).toBeUndefined();
  });
});
