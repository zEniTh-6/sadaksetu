import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReportReview } from "@/app/(staff)/review/[id]/ReportReview";
import { PublicPhotoList } from "@/app/(staff)/public-photos/PublicPhotoList";
import { RejectionReview } from "@/app/(staff)/rejections/[id]/RejectionReview";
import { RejectionList } from "@/app/(staff)/rejections/RejectionList";
import { ReviewQueue } from "@/app/(staff)/review/ReviewQueue";
import * as api from "@/lib/api";
import type { ReviewIssue } from "@/lib/issues";
import type { SiteCheck } from "@/lib/siteChecks";
import { DEFAULT_MAP_TILES } from "@/lib/mapTiles";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getJson: jest.fn(),
  postJson: jest.fn(),
  getPhoto: jest.fn(),
}));
jest.mock("@/components/ReportMap", () => ({
  ReportMap: (props: object) => <pre>{JSON.stringify(props)}</pre>,
}));
const push = jest.fn();
const router = { push };
jest.mock("next/navigation", () => ({ useRouter: () => router }));

const getJson = jest.mocked(api.getJson);
const postJson = jest.mocked(api.postJson);

const summary = {
  status: "REPORTED" as const,
  voice: null,
  latitude: 16.8524,
  longitude: 74.5815,
  closure: null,
  photoUrl: "/issues/1/photo",
  thumbnailUrl: "/issues/1/thumbnail",
  createdAt: "2027-01-04T04:45:10.000Z",
};

function report(changes: Partial<ReviewIssue> = {}): ReviewIssue {
  return {
    ...summary,
    id: 1,
    reference: "SMKC-000001",
    description: "Deep pothole",
    distinctSupporters: 0,
    firstSupportAt: null,
    lastSupportAt: null,
    timeline: [
      { status: "REPORTED", reason: null, changedAt: summary.createdAt },
    ],
    reporter: { fullName: "Asha Patil", phone: "9876543210" },
    photo: {
      id: 7,
      isPublic: false,
      capturedAt: null,
      deviceTime: null,
      receivedAt: summary.createdAt,
      latitude: 16.8596,
      longitude: 74.5815,
      accuracyM: 10,
    },
    deviceDistanceM: 801,
    duplicateOf: null,
    duplicates: [],
    infoRequests: [],
    recording: null,
    siteChecks: [],
    rejectionDetails: [],
    flags: [flag(5, "LOCATION_MISMATCH"), flag(6, "VALIDATION_PENDING")],
    possibleDuplicates: [
      {
        ...summary,
        id: 9,
        reference: "SMKC-000009",
        description: "Same hole",
        voice: null,
        distanceM: 12,
        textSimilarity: 0.82,
        isPhotoSimilar: true,
      },
    ],
    otherNearby: [],
    aiCheck: { state: "PENDING" },
    earlierPhotos: [],
    recurrence: null,
    ...changes,
  };
}

function flag(id: number, type: ReviewIssue["flags"][number]["type"]) {
  return {
    id,
    type,
    reason: `Why ${type}`,
    relatedIssueId: null,
    raisedAt: summary.createdAt,
    confirmation: null,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(api.getPhoto).mockResolvedValue({} as Blob);
});

async function open(issue = report()) {
  getJson.mockResolvedValue({ issue });
  render(<ReportReview id={1} mapTiles={DEFAULT_MAP_TILES} />);
  await screen.findByText("Status history");
  return userEvent.setup();
}

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));

test("shows the evidence, flags with reasons and possible duplicates", async () => {
  await open();

  expect(screen.getByText("Why LOCATION_MISMATCH")).toBeInTheDocument();
  expect(screen.getByText(/"accuracyM":10.*"distanceM":801/)).toBeVisible();
  expect(screen.getByText(/12 m away/)).toBeInTheDocument();
  expect(
    screen.getByText("Similar photo. Descriptions 82% similar"),
  ).toBeVisible();
  expect(screen.getByRole("link", { name: "SMKC-000009" })).toHaveAttribute(
    "href",
    "/review/9",
  );
});

test("shows the AI result, the earlier photo and the earlier repair", async () => {
  await open(
    report({
      aiCheck: {
        state: "DONE",
        reason: "POTHOLE",
        confidence: 0.81,
        model: { name: "a-model", version: "1.2" },
        confirmedAt: null,
        risk: { level: "HIGH", count: 2, size: 0.12, confidence: 0.81 },
      },
      earlierPhotos: [
        {
          id: 3,
          photoUrl: "/officer/issues/1/photos/3",
          receivedAt: summary.createdAt,
        },
      ],
      recurrence: {
        issueId: 4,
        reference: "SMKC-000004",
        resolvedAt: summary.createdAt,
        contractor: "Krishna Roadworks",
        distanceM: 18,
        repairCount: 2,
        radiusM: 60,
        cause: null,
      },
    }),
  );

  expect(screen.getByText("A pothole was found")).toBeVisible();
  expect(
    screen.getByText(
      "2 potholes, the largest covers 12% of the photo, 81% sure",
    ),
  ).toBeVisible();
  expect(screen.getByText("a-model 1.2, confidence 81%")).toBeVisible();
  expect(api.getPhoto).toHaveBeenCalledWith("/officer/issues/1/photos/3");
  expect(screen.getByText("Krishna Roadworks")).toBeVisible();
  expect(screen.getByText("Approved repairs within 60 m")).toBeVisible();
  expect(screen.getByText("They may be different potholes.")).toBeVisible();
});

test.each([
  ["PENDING", "The photo has not been checked yet."],
  ["FAILED", "AI check failed"],
] as const)("a %s check says so", async (state, text) => {
  await open(report({ aiCheck: { state } }));
  expect(screen.getByText(text)).toBeVisible();
  expect(button("Accept")).toBeEnabled();
});

test("says that the citizen confirmed a doubted photo", async () => {
  await open(
    report({
      aiCheck: {
        state: "DONE",
        reason: "PERSON",
        confidence: 0.99,
        model: { name: "a-model", version: "1.2" },
        confirmedAt: summary.createdAt,
        risk: null,
      },
    }),
  );
  expect(screen.getByText("Looks like a person, not a road")).toBeVisible();
  expect(screen.getByText("The citizen confirmed this report")).toBeVisible();
});

test("a report that was not suggested can still be linked", async () => {
  const [near] = report().possibleDuplicates;
  const user = await open(
    report({
      possibleDuplicates: [],
      otherNearby: [{ ...near, textSimilarity: 0.3, isPhotoSimilar: false }],
    }),
  );
  expect(
    screen.getByText("No nearby report looks like this one."),
  ).toBeVisible();
  expect(screen.getByText("Descriptions 30% similar")).toBeVisible();

  await user.click(button("Link as duplicate"));

  expect(inDialog().getByText("SMKC-000009")).toBeVisible();
});

test("a double click accepts only once", async () => {
  const user = await open();
  let finish: (value: unknown) => void = () => {};
  postJson.mockReturnValue(new Promise((resolve) => (finish = resolve)));

  await user.dblClick(button("Accept"));

  expect(postJson).toHaveBeenCalledTimes(1);
  expect(postJson).toHaveBeenCalledWith("/officer/issues/1/accept", undefined);
  expect(button("Accept")).toBeDisabled();
  expect(button("Reject")).toBeDisabled();

  finish({ issue: report({ status: "ACKNOWLEDGED" }) });
  expect(await screen.findByText("Report accepted")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Request more info" }),
  ).toBeNull();
  expect(button("Reject")).toBeEnabled();
});

test("rejecting needs a reason, and details for Other", async () => {
  const user = await open();
  postJson.mockResolvedValue({
    issue: report({
      closure: {
        type: "REJECTED",
        reason: "Private land",
        closedAt: summary.createdAt,
      },
    }),
  });

  await user.click(button("Reject"));
  const submit = inDialog().getByRole("button", { name: "Reject" });
  await user.click(submit);
  expect(inDialog().getByLabelText("Reason")).toBeInvalid();

  await user.selectOptions(inDialog().getByLabelText("Reason"), "Other");
  await user.click(submit);
  expect(inDialog().getByLabelText("Details")).toBeInvalid();
  expect(postJson).not.toHaveBeenCalled();

  await user.type(inDialog().getByLabelText("Details"), "Private land");
  await user.dblClick(submit);
  expect(postJson.mock.calls).toEqual([
    ["/officer/issues/1/reject", { reason: "OTHER", details: "Private land" }],
  ]);
  expect(await screen.findByText("Report rejected")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByText("This report is closed")).toBeInTheDocument();
});

test("links a chosen duplicate", async () => {
  const user = await open();
  postJson.mockResolvedValue({ issue: report() });

  await user.click(button("Link as duplicate"));
  const submit = inDialog().getByRole("button", { name: "Link as duplicate" });
  await user.click(submit);
  expect(inDialog().getByText("Choose a report")).toBeInTheDocument();
  expect(inDialog().getByText("Give a reason")).toBeInTheDocument();

  await user.click(inDialog().getByRole("radio"));
  await user.type(inDialog().getByLabelText("Reason"), "Same hole");
  await user.click(submit);

  expect(postJson.mock.calls).toEqual([
    [
      "/officer/issues/1/link-duplicate",
      { mainIssueId: 9, reason: "Same hole" },
    ],
  ]);
});

test("cannot link without a candidate", async () => {
  await open(report({ possibleDuplicates: [] }));

  expect(button("Link as duplicate")).toBeDisabled();
});

test("a retried question has the same request id", async () => {
  const id = "5f0c1f0e-6f55-4c3e-9a0c-0d4f6a1b2c3d";
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    value: () => id,
    configurable: true,
  });
  const user = await open();
  postJson.mockRejectedValueOnce(new api.ApiError(0, "Not reached"));
  postJson.mockResolvedValueOnce({ issue: report() });

  await user.click(button("Request more info"));
  await user.type(
    inDialog().getByLabelText("Question to the citizen"),
    "Which lane?",
  );
  const submit = inDialog().getByRole("button", { name: "Request more info" });
  await user.click(submit);
  expect(await inDialog().findByRole("alert")).toHaveTextContent("Not reached");
  await user.click(submit);

  expect(await screen.findByText("Question sent to the citizen")).toBeVisible();
  const body = { message: "Which lane?", clientRequestId: id };
  expect(postJson.mock.calls.map(([, sent]) => sent)).toEqual([body, body]);
});

test("clears and confirms flags with a reason", async () => {
  const user = await open();
  postJson.mockResolvedValue({ issue: report() });
  expect(
    screen.queryByRole("button", { name: /Confirm the flag "Check pending"/ }),
  ).toBeNull();

  await user.click(button(/Confirm the flag "Location mismatch"/));
  const submit = inDialog().getByRole("button", { name: "Confirm" });
  await user.click(submit);
  expect(postJson).not.toHaveBeenCalled();
  await user.type(inDialog().getByLabelText("Reason"), "Far away");
  await user.click(submit);
  await screen.findByText("Flag confirmed");

  await user.click(button(/Clear the flag "Check pending"/));
  await user.type(inDialog().getByLabelText("Reason"), "Looked at it");
  await user.click(inDialog().getByRole("button", { name: "Clear" }));
  await screen.findByText("Flag cleared");

  expect(postJson.mock.calls).toEqual([
    ["/officer/issues/1/flags/5/confirm", { reason: "Far away" }],
    ["/officer/issues/1/flags/6/clear", { reason: "Looked at it" }],
  ]);
});

test.each(["ESCALATED", "DAMAGE_VISIBLE"] as const)(
  "leaves the flag %s for the Admin",
  async (type) => {
    await open(report({ flags: [flag(7, type)] }));

    expect(screen.getByText(/Only an Admin decides/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /flag/ })).toBeNull();
  },
);

test("offers to load the report again after a conflict", async () => {
  const user = await open();
  postJson.mockRejectedValue(
    new api.ApiError(409, "This issue is already ACKNOWLEDGED."),
  );

  await user.click(button("Accept"));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    /already ACKNOWLEDGED/,
  );
  getJson.mockResolvedValue({ issue: report({ status: "ACKNOWLEDGED" }) });
  await user.click(button("Load the report again"));

  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Accept" })).toBeNull(),
  );
});

describe("queue", () => {
  test("lists reports with flags and support, page by page", async () => {
    const user = userEvent.setup();
    getJson.mockResolvedValue({
      issues: [
        report({
          distinctSupporters: 4,
          firstSupportAt: "2027-01-01T10:00:00Z",
          lastSupportAt: "2027-01-07T11:00:00Z",
        }),
      ],
      page: 2,
      pageSize: 20,
      total: 41,
    });
    render(<ReviewQueue page={2} />);

    const table = within(await screen.findByRole("table"));
    expect(getJson).toHaveBeenCalledWith("/officer/queue?page=2");
    expect(table.getByRole("link", { name: "SMKC-000001" })).toHaveAttribute(
      "href",
      "/review/1?page=2",
    );
    expect(table.getByText("Location mismatch")).toBeInTheDocument();
    expect(table.getByText("4 people over 6 days")).toBeInTheDocument();
    expect(screen.getByText("Page 2 of 3")).toBeInTheDocument();
    await user.click(button("Next"));
    expect(push).toHaveBeenCalledWith("/review?page=3");
  });

  test("shows an empty queue and an error", async () => {
    const user = userEvent.setup();
    getJson.mockRejectedValueOnce(new api.ApiError(0, "Not reached"));
    getJson.mockResolvedValueOnce({
      issues: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });
    render(<ReviewQueue page={1} />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Not reached");
    await user.click(button("Try again"));

    expect(await screen.findByText("No reports are waiting")).toBeVisible();
  });
});

test("making a photo private again needs a reason", async () => {
  const isPublic = report();
  isPublic.photo = { ...isPublic.photo, isPublic: true };
  const user = await open(isPublic);

  await user.click(button("Make private again"));
  const submit = inDialog().getByRole("button", { name: "Make private" });
  await user.click(submit);
  expect(postJson).not.toHaveBeenCalled();
  await user.type(
    inDialog().getByLabelText("Why should it not be public?"),
    "A number plate is visible",
  );
  getJson.mockResolvedValue({ issue: report() });
  await user.click(submit);

  expect(postJson.mock.calls).toEqual([
    [
      "/officer/issues/1/photos/7/unpublish",
      { reason: "A number plate is visible" },
    ],
  ]);
  expect(await screen.findByText("The photo is private again")).toBeVisible();
  expect(
    await screen.findByRole("button", { name: "Mark as safe to publish" }),
  ).toBeEnabled();
});

test("the photo of a closed report cannot be published", async () => {
  await open(
    report({
      closure: {
        type: "REJECTED",
        reason: "Private land",
        closedAt: summary.createdAt,
      },
    }),
  );
  expect(
    screen.queryByRole("button", { name: "Mark as safe to publish" }),
  ).toBeNull();
});

test("a public photo can be made private from the list", async () => {
  const user = userEvent.setup();
  const page = { page: 1, pageSize: 20 };
  const photo = {
    issueId: 1,
    reference: "SMKC-000001",
    description: "Deep pothole",
    thumbnailUrl: "/issues/1/thumbnail",
  };
  getJson.mockResolvedValue({
    ...page,
    photos: [
      { ...photo, id: 8, kind: "REPAIR" },
      { ...photo, id: 7, kind: "REPORT" },
    ],
    total: 2,
  });
  render(<PublicPhotoList />);

  const links = await screen.findAllByRole("link", { name: "SMKC-000001" });
  expect(links.map((link) => link.getAttribute("href"))).toEqual([
    "/evidence/1",
    "/review/1",
  ]);
  await user.click(
    button("Make private again, SMKC-000001, Contractor's repair"),
  );
  await user.type(inDialog().getByRole("textbox"), "A face is visible");
  getJson.mockResolvedValue({ ...page, photos: [], total: 0 });
  await user.click(inDialog().getByRole("button", { name: "Make private" }));

  expect(postJson.mock.calls).toEqual([
    ["/officer/issues/1/photos/8/unpublish", { reason: "A face is visible" }],
  ]);
  expect(await screen.findByText("No public photos")).toBeVisible();
  expect(screen.getByText("The photo is private again")).toBeVisible();
});

test("a withdrawn report says so and has nothing to decide", async () => {
  await open(
    report({
      closure: {
        type: "WITHDRAWN",
        reason: "Sent by mistake",
        closedAt: summary.createdAt,
      },
    }),
  );
  expect(screen.getByText("Withdrawn by the citizen")).toBeVisible();
  expect(screen.getByText("Sent by mistake")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Accept" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
});

describe("a site check", () => {
  const check = (changes: Partial<SiteCheck> = {}): SiteCheck => ({
    siteCheckId: 4,
    reason: "The report looks suspicious",
    note: "Third today",
    requestedBy: "Sunita Patil",
    requestedAt: summary.createdAt,
    state: "FINISHED",
    cancelReason: null,
    visits: [
      {
        id: 1,
        officer: "Ravi Kale",
        finding: "NOT_FOUND",
        size: null,
        notes: "Both sides",
        isFarAway: true,
        isLocationMissing: false,
        startedAt: summary.createdAt,
        finishedAt: summary.createdAt,
        photos: [],
      },
    ],
    ...changes,
  });
  const buttons = () =>
    screen.getAllByRole("button").map((button) => button.textContent);

  test("can be requested with a reason", async () => {
    const user = await open(report());
    postJson.mockResolvedValue({
      issue: report({ siteChecks: [check({ state: "OPEN", visits: [] })] }),
    });
    await user.click(
      screen.getByRole("button", { name: "Request site check" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    await user.click(
      dialog.getByRole("button", { name: "Request site check" }),
    );
    expect(postJson).not.toHaveBeenCalled();
    await user.selectOptions(dialog.getByRole("combobox"), "HIGH_RISK");
    await user.click(
      dialog.getByRole("button", { name: "Request site check" }),
    );

    expect(postJson).toHaveBeenCalledWith("/officer/issues/1/site-check", {
      reason: "HIGH_RISK",
      note: "",
    });
    expect(
      await screen.findByText(/You can still decide now/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept" })).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Request site check" }),
    ).toBeNull();
  });

  test("that found nothing offers the question first", async () => {
    await open(report({ siteChecks: [check()] }));
    const names = buttons();
    expect(names.indexOf("Request more info")).toBeLessThan(
      names.indexOf("Accept"),
    );
    expect(names.indexOf("Request more info")).toBeLessThan(
      names.indexOf("Reject"),
    );
    expect(screen.getByText(/before you reject the report/)).toBeVisible();
    expect(
      screen.getByText("A site photo was taken far from the pin"),
    ).toBeVisible();
    expect(screen.getByText("Both sides")).toBeVisible();
  });

  test("that confirmed it shows what the size means", async () => {
    const [visit] = check().visits;
    await open(
      report({
        siteChecks: [
          check({
            visits: [{ ...visit, finding: "CONFIRMED", size: "LARGE" }],
          }),
        ],
      }),
    );
    expect(screen.getByText("Large, over 1 m across")).toBeVisible();
    expect(buttons().indexOf("Accept")).toBeLessThan(
      buttons().indexOf("Request more info"),
    );
  });
});

test("a question that nobody answered says so", async () => {
  const question = {
    id: 1,
    question: "Where exactly is it?",
    createdAt: summary.createdAt,
    answer: null,
    answeredAt: null,
    photo: null,
  };
  await open(report({ infoRequests: [{ ...question, isUnanswered: true }] }));
  expect(screen.getByText("No answer")).toBeVisible();
});

describe("rejected reports with new details", () => {
  const rejected = {
    ...summary,
    id: 1,
    reference: "SMKC-000001",
    description: "Deep pothole",
    closure: {
      type: "REJECTED" as const,
      reason: "The photo is not clear enough",
      closedAt: summary.createdAt,
    },
  };
  const details = "It is behind the tea stall";

  test("are listed with the wait", async () => {
    getJson.mockResolvedValue({
      rejections: [{ ...rejected, details, waitingSince: summary.createdAt }],
    });
    render(<RejectionList />);
    expect(await screen.findByText(details)).toBeVisible();
    expect(screen.getByText(/^4 Jan 2027/)).toBeVisible();
    expect(screen.getByRole("link", { name: /SMKC-000001/ })).toHaveAttribute(
      "href",
      "/rejections/1",
    );
  });

  test("an Admin undoes or keeps the rejection, with a reason", async () => {
    const issue = {
      ...rejected,
      rejectedBy: "Sunita Patil",
      questions: [],
      siteChecks: [],
      detail: {
        id: 9,
        details,
        sentAt: summary.createdAt,
        photo: null,
        decision: null,
        decisionReason: null,
        decidedAt: null,
      },
    };
    getJson.mockResolvedValue({ issue });
    postJson.mockResolvedValue({
      issue: {
        ...issue,
        detail: {
          ...issue.detail,
          decision: "KEPT",
          decisionReason: "Still not clear",
        },
      },
    });
    const user = userEvent.setup();
    render(<RejectionReview id={1} />);
    expect(await screen.findByText(details)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Undo the rejection" }),
    ).toBeVisible();

    await user.click(
      screen.getByRole("button", { name: "Keep the rejection" }),
    );
    const dialog = within(screen.getByRole("dialog"));
    const keep = dialog.getByRole("button", { name: "Keep the rejection" });
    await user.click(keep);
    expect(postJson).not.toHaveBeenCalled();
    await user.type(dialog.getByRole("textbox"), "Still not clear");
    await user.click(keep);

    expect(postJson).toHaveBeenCalledWith("/admin/rejections/1/keep", {
      detailId: 9,
      reason: "Still not clear",
    });
    expect(await screen.findByText("Still not clear")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Undo the rejection" }),
    ).toBeNull();
  });
});

describe("the cause of a recurrence", () => {
  const recurrence = {
    issueId: 4,
    reference: "SMKC-000004",
    resolvedAt: summary.createdAt,
    contractor: "Krishna Roadworks",
    distanceM: 18,
    repairCount: 1,
    radiusM: 50,
    cause: null,
  };

  test("is recorded with a reason, and warns who reads it", async () => {
    await open(report({ recurrence }));
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Record the cause" }));
    const form = within(screen.getByRole("dialog"));
    expect(form.getByText(/The contractor reads this cause/)).toBeVisible();
    const save = () =>
      user.click(form.getByRole("button", { name: "Save the cause" }));
    await save();
    expect(form.getAllByText("Choose a cause").length).toBeGreaterThan(1);
    expect(postJson).not.toHaveBeenCalled();

    const cause = {
      cause: "UTILITY_WORK" as const,
      reason: "A new pipe",
      recordedBy: "Suresh Patil",
      recordedAt: summary.createdAt,
    };
    postJson.mockResolvedValue({
      issue: report({ recurrence: { ...recurrence, cause } }),
    });
    await user.selectOptions(form.getByRole("combobox"), "UTILITY_WORK");
    await user.type(form.getByRole("textbox"), "A new pipe");
    await save();

    expect(postJson).toHaveBeenCalledWith(
      "/officer/issues/1/recurrence-cause",
      { cause: "UTILITY_WORK", reason: "A new pipe" },
    );
    expect(
      await screen.findByText("Utility work: A new pipe"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Record the cause" }),
    ).toBeNull();
  });

  test("cannot be recorded for a closed report", async () => {
    await open(
      report({
        recurrence,
        closure: {
          type: "REJECTED",
          reason: "Not a pothole",
          closedAt: summary.createdAt,
        },
      }),
    );
    expect(screen.getByText("Cause not recorded")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Record the cause" }),
    ).toBeNull();
  });
});

describe("a voice message", () => {
  const voice = {
    language: "mr" as const,
    textState: "UNCHECKED" as const,
    isKept: true,
  };
  const details = {
    originalText: "मोठा खड्डा",
    checkedBy: null,
    checkedAt: null,
    deletedAt: null,
  };
  const withVoice = (changes = {}, checked = {}) =>
    report({
      description: "मोठा खड्डा",
      voice: { ...voice, ...changes },
      recording: { ...voice, ...changes, ...details, ...checked },
    });
  const play = () => screen.getByRole("button", { name: "Play the recording" });

  test("is loaded again for every playback, and not kept", async () => {
    const create = jest.fn(() => "blob:sound");
    const revoke = jest.fn();
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
    const user = await open(withVoice());
    expect(screen.getByText(/not checked by the citizen/)).toBeVisible();
    const loads = () =>
      jest
        .mocked(api.getPhoto)
        .mock.calls.filter(([path]) => path === "/issues/1/recording").length;
    expect(loads()).toBe(0);

    await user.click(play());
    fireEvent.ended(
      await screen.findByLabelText("Voice message of the citizen"),
    );
    expect(revoke).toHaveBeenCalledWith("blob:sound");
    await user.click(play());
    expect(loads()).toBe(2);
  });

  test("says when it can no longer be played", async () => {
    const user = await open(withVoice());
    jest
      .mocked(api.getPhoto)
      .mockRejectedValue(
        new api.ApiError(404, "There is no recording anymore."),
      );
    await user.click(play());
    expect(
      await screen.findByText("There is no recording anymore."),
    ).toBeVisible();
  });

  test("the Officer corrects the text, and the first one stays visible", async () => {
    const user = await open(withVoice());
    await user.click(
      screen.getByRole("button", { name: "Check the description" }),
    );
    const form = within(screen.getByRole("dialog"));
    const text = form.getByRole("textbox");
    expect(text).toHaveValue("मोठा खड्डा");
    await user.clear(text);
    await user.click(form.getByRole("button", { name: /Save/ }));
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({
      issue: {
        ...withVoice(
          { textState: "OFFICER" },
          { checkedBy: "Suresh Patil", checkedAt: summary.createdAt },
        ),
        description: "Large pothole",
      },
    });
    await user.type(text, "Large pothole");
    await user.click(form.getByRole("button", { name: /Save/ }));
    expect(postJson).toHaveBeenCalledWith("/officer/issues/1/description", {
      description: "Large pothole",
    });
    expect(
      await screen.findByText("Written at first: मोठा खड्डा"),
    ).toBeVisible();
    expect(screen.getByText(/Checked by Suresh Patil/)).toBeVisible();
  });

  test("what the citizen read cannot be changed, and a deleted one not played", async () => {
    await open(withVoice({ textState: "CITIZEN", isKept: false }));
    expect(screen.getByText(/The recording was deleted/)).toBeVisible();
    for (const name of ["Play the recording", "Check the description"]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
  });
});
