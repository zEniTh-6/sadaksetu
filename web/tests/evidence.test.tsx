import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RepairEvidence } from "@/app/(staff)/evidence/[id]/RepairEvidence";
import { EvidenceQueue } from "@/app/(staff)/evidence/EvidenceQueue";
import { PublicationList } from "@/app/(staff)/evidence/PublicationList";
import { DecisionQueue } from "@/app/(staff)/repairs/DecisionQueue";
import * as api from "@/lib/api";
import type {
  OpenSubmission,
  RepairDetails,
  RepairPhoto,
  Visit,
} from "@/lib/repairs";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getJson: jest.fn(),
  postJson: jest.fn(),
  getPhoto: jest.fn(),
}));
const router = { push: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => router }));

const getJson = jest.mocked(api.getJson);
const postJson = jest.mocked(api.postJson);
const getPhoto = jest.mocked(api.getPhoto);

let ids = 1;
function photo(name: string, distanceM: number | null = 3): RepairPhoto {
  return {
    id: ids++,
    isPublic: false,
    capturedAt: "2027-01-20T05:00:00.000Z",
    receivedAt: "2027-01-20T05:10:00.000Z",
    latitude: distanceM === null ? null : 16.8524,
    longitude: distanceM === null ? null : 74.5815,
    accuracyM: distanceM === null ? null : 8,
    distanceM,
    photoUrl: `/${name}`,
    thumbnailUrl: `/${name}/thumbnail`,
  };
}

function visit(changes: Partial<Visit> = {}): Visit {
  return {
    id: 3,
    officer: "Sunita Patil",
    isOwn: true,
    finding: "REPAIRED",
    differenceReason: null,
    notes: null,
    isFarAway: false,
    isLocationMissing: false,
    flags: [],
    startedAt: "2027-01-21T05:00:00.000Z",
    finishedAt: "2027-01-21T05:10:00.000Z",
    revisitAskedAt: null,
    revisitReason: null,
    photos: [photo("site")],
    ...changes,
  };
}

function submission(changes: Partial<OpenSubmission> = {}): OpenSubmission {
  return {
    id: 9,
    state: "SUBMITTED",
    isHidden: false,
    receivedAt: "2027-01-20T05:10:00.000Z",
    contractor: "Krishna Roadworks",
    note: "Hot mix",
    lateArrival: null,
    decidedAt: null,
    decisionReason: null,
    decidedFinding: null,
    completedAt: null,
    isOnTime: null,
    flags: [],
    photos: [photo("repair-1", 1112), photo("repair-2")],
    visits: [visit()],
    decision: {
      visitId: 3,
      finding: "REPAIRED",
      isRevisitAsked: false,
      needsApprovalReason: false,
    },
    ...changes,
  };
}

const hidden = {
  id: 9,
  state: "SUBMITTED" as const,
  receivedAt: "2027-01-20T05:10:00.000Z",
  isHidden: true as const,
};

function issue(changes: Partial<RepairDetails> = {}): RepairDetails {
  return {
    id: 1,
    reference: "SMKC-000001",
    status: "IN_PROGRESS",
    description: "Deep pothole",
    voice: null,
    latitude: 16.8524,
    longitude: 74.5815,
    closure: null,
    photoUrl: "/issues/1/photo",
    thumbnailUrl: "/issues/1/thumbnail",
    createdAt: "2027-01-04T04:45:10.000Z",
    priority: "HIGH",
    priorityName: "High",
    deadline: "2027-01-25",
    isPaused: true,
    isOverdue: false,
    remainingDays: 3,
    reportPhoto: photo("report", 0),
    flags: [],
    waiting: {
      waitingFor: "DECISION",
      waitingSince: "2027-01-21T05:10:00.000Z",
      revisitReason: null,
    },
    mayVerify: true,
    submissions: [submission()],
    ...changes,
  };
}

async function open(loaded = issue(), role: "OFFICER" | "ADMIN" = "ADMIN") {
  const user = userEvent.setup();
  getJson.mockResolvedValue({ issue: loaded });
  render(<RepairEvidence id={1} role={role} />);
  await screen.findByRole("heading", { name: "Details" });
  return user;
}

const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));

beforeEach(() => {
  jest.resetAllMocks();
  getPhoto.mockResolvedValue({} as Blob);
});

test("the three photos are shown with their facts", async () => {
  const user = await open();

  for (const path of ["/report", "/repair-1", "/site"]) {
    expect(getPhoto).toHaveBeenCalledWith(path);
  }
  expect(screen.getByText("1112 m")).toBeInTheDocument();
  expect(
    screen.getByText("The deadline is paused while this waits for you."),
  ).toBeInTheDocument();

  await user.click(button("Contractor's repair, photo 2"));
  expect(getPhoto).toHaveBeenCalledWith("/repair-2");
  expect(screen.queryByText("1112 m")).toBeNull();
});

test("a flag about a site photo is shown with that visit", async () => {
  const flags = [
    {
      id: 6,
      type: "LOCATION_MISMATCH" as const,
      reason: "Site photo of the Officer: far away",
      relatedIssueId: null,
      raisedAt: "2027-01-21T05:00:00.000Z",
      confirmation: null,
    },
  ];
  await open(
    issue({ submissions: [submission({ visits: [visit({ flags })] })] }),
  );

  const reason = screen.getByText("Site photo of the Officer: far away");
  const noFlags = screen.getAllByText("No open flags").at(-1)!;
  expect(
    noFlags.compareDocumentPosition(reason) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

const toVisit = {
  waitingFor: "VISIT" as const,
  waitingSince: "2027-01-20T05:10:00.000Z",
  revisitReason: null,
};

test("an Officer sees nothing before the own visit", async () => {
  await open(issue({ waiting: toVisit, submissions: [hidden] }), "OFFICER");

  expect(screen.getByText("Hidden until you visit")).toBeInTheDocument();
  expect(
    screen.getByText("An Officer has to visit the place"),
  ).toBeInTheDocument();
  expect(getPhoto.mock.calls.flat()).toEqual(["/report"]);
});

test("the Officer who assigned the job may be kept out", async () => {
  await open(
    issue({ waiting: toVisit, mayVerify: false, submissions: [hidden] }),
    "OFFICER",
  );

  expect(
    screen.getByText("Another Officer has to check this repair"),
  ).toBeInTheDocument();
});

test("an Officer can read the evidence, but decides nothing", async () => {
  await open(issue(), "OFFICER");

  expect(
    screen.getByText("An Admin decides about this repair"),
  ).toBeInTheDocument();
  expect(
    screen.getByText(/^For the Admin since 21 Jan 2027/),
  ).toBeInTheDocument();
  for (const name of ["Approve", "Reject", "Ask for another visit"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
  expect(getJson).toHaveBeenCalledWith("/officer/issues/1/repairs");
});

describe("approving", () => {
  test("sends one request and shows the result", async () => {
    const user = await open();
    const approved = submission({
      state: "APPROVED",
      decidedAt: "2027-01-22T05:00:00.000Z",
      completedAt: "2027-01-20T05:10:00.000Z",
      isOnTime: true,
    });
    postJson.mockResolvedValue({
      issue: issue({ status: "RESOLVED", submissions: [approved] }),
    });

    await user.click(button("Approve"));
    await user.dblClick(dialog().getByRole("button", { name: "Approve" }));

    expect(
      await screen.findByText("Repair approved. The issue is resolved."),
    ).toBeInTheDocument();
    expect(postJson).toHaveBeenCalledTimes(1);
    expect(postJson).toHaveBeenCalledWith("/admin/repairs/1/approve", {
      visitId: 3,
      reason: "",
    });
    expect(screen.getByText(/^Done .*, in time$/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  });

  test("needs a reason if the place of the site photo is not certain", async () => {
    const user = await open(
      issue({
        submissions: [
          submission({
            visits: [visit({ isFarAway: true })],
            decision: {
              visitId: 3,
              finding: "REPAIRED",
              isRevisitAsked: false,
              needsApprovalReason: true,
            },
          }),
        ],
      }),
    );

    await user.click(button("Approve"));
    await user.click(dialog().getByRole("button", { name: "Approve" }));
    expect(dialog().getByText("Give a reason")).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({ issue: issue() });
    await user.type(dialog().getByRole("textbox"), "No signal");
    await user.click(dialog().getByRole("button", { name: "Approve" }));
    expect(postJson).toHaveBeenCalledWith("/admin/repairs/1/approve", {
      visitId: 3,
      reason: "No signal",
    });
  });

  test("is not offered if the latest finding is something else", async () => {
    await open(
      issue({
        submissions: [
          submission({
            visits: [
              visit(),
              visit({
                id: 4,
                officer: "Ravi Kale",
                isOwn: false,
                finding: "NOT_REPAIRED",
                differenceReason: "The patch is next to it",
              }),
            ],
            decision: {
              visitId: 4,
              finding: "NOT_REPAIRED",
              isRevisitAsked: false,
              needsApprovalReason: false,
            },
          }),
        ],
      }),
    );

    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(button("Reject")).toBeEnabled();
    expect(screen.getByText("Repaired")).toBeInTheDocument();
    expect(screen.getByText("Not repaired")).toBeInTheDocument();
    expect(screen.getByText(/The patch is next to it/)).toBeInTheDocument();
  });
});

test("rejecting needs a reason, and a newer finding asks to reload", async () => {
  const user = await open();
  await user.click(button("Reject"));
  await user.click(dialog().getByRole("button", { name: "Reject" }));
  expect(dialog().getByText("Give a reason")).toBeInTheDocument();
  expect(postJson).not.toHaveBeenCalled();

  postJson.mockRejectedValue(
    new api.ApiError(409, "There is a newer finding for this repair."),
  );
  await user.type(dialog().getByRole("textbox"), "The edge is loose");
  await user.click(dialog().getByRole("button", { name: "Reject" }));

  expect(
    await dialog().findByText(/There is a newer finding/),
  ).toBeInTheDocument();
  expect(
    dialog().getByRole("button", { name: "Load the report again" }),
  ).toBeEnabled();
});

test("a repair that is partly done is sent back to finish", async () => {
  const user = await open(
    issue({
      submissions: [
        submission({
          visits: [visit({ finding: "PARTLY_REPAIRED" })],
          decision: {
            visitId: 3,
            finding: "PARTLY_REPAIRED",
            isRevisitAsked: false,
            needsApprovalReason: false,
          },
        }),
      ],
    }),
  );
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();

  await user.click(button("Send back to finish"));
  const send = dialog().getByRole("button", { name: "Send back to finish" });
  await user.click(send);
  expect(dialog().getByText("Give a reason")).toBeInTheDocument();
  expect(postJson).not.toHaveBeenCalled();

  const sentBack = submission({
    state: "REJECTED",
    decidedAt: "2027-01-22T05:00:00.000Z",
    decisionReason: "The right edge",
    decidedFinding: "PARTLY_REPAIRED",
  });
  postJson.mockResolvedValue({
    issue: issue({ waiting: null, submissions: [sentBack] }),
  });
  await user.type(dialog().getByRole("textbox"), "The right edge");
  await user.click(send);

  expect(postJson).toHaveBeenCalledWith("/admin/repairs/1/reject", {
    visitId: 3,
    reason: "The right edge",
  });
  expect(await screen.findByText("Sent back to finish")).toBeInTheDocument();
  expect(screen.queryByText("Rejected")).toBeNull();
});

test("asking for another visit stops every decision until then", async () => {
  const user = await open();
  const reason = "The photo is too dark";
  const waiting = { ...toVisit, revisitReason: reason };
  postJson.mockResolvedValue({
    issue: issue({
      waiting,
      submissions: [
        submission({
          decision: {
            visitId: 3,
            finding: "REPAIRED",
            isRevisitAsked: true,
            needsApprovalReason: false,
          },
        }),
      ],
    }),
  });

  await user.click(button("Ask for another visit"));
  await user.type(dialog().getByRole("textbox"), reason);
  await user.click(
    dialog().getByRole("button", { name: "Ask for another visit" }),
  );

  expect(postJson).toHaveBeenCalledWith("/admin/repairs/1/ask-visit", {
    visitId: 3,
    reason,
  });
  expect(
    await screen.findByText("Waiting for another visit"),
  ).toBeInTheDocument();
  for (const name of ["Approve", "Reject", "Ask for another visit"]) {
    expect(screen.queryByRole("button", { name })).toBeNull();
  }
});

test("every attempt is shown, the latest one first", async () => {
  await open(
    issue({
      submissions: [
        submission({
          id: 8,
          state: "REJECTED",
          decidedAt: "2027-01-22T05:00:00.000Z",
          decisionReason: "The edge is loose",
        }),
        submission(),
      ],
    }),
  );

  const attempts = screen.getAllByRole("region", { name: /^Repair \d$/ });
  expect(attempts).toHaveLength(2);
  expect(attempts[0]).toHaveAccessibleName("Repair 2");
  expect(within(attempts[1]).getByText("The edge is loose")).toBeVisible();
  expect(within(attempts[1]).queryByRole("button", { name: "Reject" })).toBe(
    null,
  );
});

const row = {
  ...issue(),
  submissionId: 9,
  submittedAt: "2027-01-20T05:10:00.000Z",
};

test("the Officer's list shows the wait and what the Admin asked", async () => {
  getJson.mockResolvedValue({
    visits: [
      { ...row, ...toVisit, revisitReason: "Too dark", ownVisit: "NONE" },
    ],
  });
  render(<EvidenceQueue />);

  expect(
    await screen.findByText(/^For a visit since 20 Jan 2027/),
  ).toBeInTheDocument();
  expect(
    screen.getByText("Another visit was asked for: Too dark"),
  ).toBeInTheDocument();
  expect(screen.getByText("Paused, 3 working days left")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /SMKC-000001/ })).toHaveAttribute(
    "href",
    "/evidence/1",
  );
});

test("the Admin's list shows the wait and the finding", async () => {
  getJson.mockResolvedValue({
    repairs: [{ ...row, ...row.waiting, finding: "PARTLY_REPAIRED" }],
  });
  render(<DecisionQueue />);

  expect(await screen.findByText("Partly repaired")).toBeInTheDocument();
  expect(
    screen.getByText(/^For the Admin since 21 Jan 2027/),
  ).toBeInTheDocument();
  expect(getJson).toHaveBeenCalledWith("/admin/repairs");
  expect(screen.getByRole("link", { name: /SMKC-000001/ })).toHaveAttribute(
    "href",
    "/repairs/1",
  );
});

test("a repair that was photographed in time shows both times", async () => {
  const lateArrival = {
    takenAt: "2027-01-18T10:30:00.000Z",
    receivedAt: "2027-01-20T05:10:00.000Z",
    deadline: "2027-01-19",
  };
  const text =
    /^Photographed 18 Jan 2027.*received 20 Jan 2027.*deadline was 19 Jan 2027, so it counts as late/;
  getJson.mockResolvedValue({
    repairs: [{ ...row, ...row.waiting, finding: "REPAIRED", lateArrival }],
  });
  const { unmount } = render(<DecisionQueue />);
  expect(await screen.findByText(text)).toBeVisible();
  unmount();

  await open(issue({ submissions: [submission({ lateArrival })] }), "ADMIN");
  expect(screen.getByText(text)).toBeVisible();
});

test("a corrected time is shown next to the one of the phone", async () => {
  const wrong = {
    ...photo("clock"),
    capturedAt: "2027-01-15T04:30:00.000Z",
    takenAt: "2027-01-20T04:30:00.000Z",
  };
  await open(
    issue({ submissions: [submission({ photos: [wrong] })] }),
    "ADMIN",
  );
  expect(
    screen.getByText(/^20 Jan 2027.*with the clock corrected$/),
  ).toBeVisible();
});

test("an Officer marks each photo on its own as safe", async () => {
  const site = { ...photo("site"), isPublic: null };
  const loaded = issue({
    submissions: [submission({ visits: [visit({ photos: [site] })] })],
  });
  const user = await open(loaded, "OFFICER");
  const [, first, second] = [
    loaded.reportPhoto,
    ...(loaded.submissions[0] as OpenSubmission).photos,
  ];
  expect(screen.getByText("No, this photo cannot be published")).toBeVisible();
  // One for the report and one for the selected repair photo.
  expect(
    screen.getAllByRole("button", { name: "Mark as safe to publish" }),
  ).toHaveLength(2);

  await user.click(button("Contractor's repair, photo 2"));
  await user.click(
    screen.getAllByRole("button", { name: "Mark as safe to publish" })[1],
  );
  expect(postJson).not.toHaveBeenCalled();
  second.isPublic = true;
  await user.click(dialog().getByRole("button", { name: "Yes, it is safe" }));

  expect(postJson.mock.calls).toEqual([
    [`/officer/issues/1/photos/${second.id}/publish`],
  ]);
  expect(
    await screen.findByText("Photo marked as safe to publish"),
  ).toBeVisible();
  expect(
    await screen.findByText("Yes, marked as safe to publish"),
  ).toBeVisible();
  await user.click(button("Contractor's repair, photo 1"));
  expect(first.isPublic).toBe(false);
  expect(screen.queryByText("Yes, marked as safe to publish")).toBeNull();
});

test("an Admin cannot mark photos", async () => {
  await open();
  expect(
    screen.queryByRole("button", { name: "Mark as safe to publish" }),
  ).toBeNull();
});

test("lists approved repairs without a public photo", async () => {
  getJson.mockResolvedValue({
    issues: [issue()],
    page: 1,
    pageSize: 20,
    total: 1,
  });
  render(<PublicationList />);

  expect(
    await screen.findByRole("heading", {
      name: "Approved repairs without a public photo",
    }),
  ).toBeVisible();
  expect(getJson).toHaveBeenCalledWith("/officer/repairs-to-publish?page=1");
  expect(screen.getByRole("link", { name: /SMKC-000001/ })).toHaveAttribute(
    "href",
    "/evidence/1",
  );
});
