import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RepairEvidence } from "@/app/(staff)/evidence/[id]/RepairEvidence";
import { EvidenceQueue } from "@/app/(staff)/evidence/EvidenceQueue";
import { RepairMismatches } from "@/app/(staff)/overview/RepairMismatches";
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

function photo(name: string, distanceM: number | null = 3): RepairPhoto {
  return {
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
    decidedAt: null,
    decisionReason: null,
    completedAt: null,
    isOnTime: null,
    flags: [],
    photos: [photo("repair-1", 1112), photo("repair-2")],
    visits: [visit()],
    decision: {
      hasOwnVisit: true,
      latestFinding: "REPAIRED",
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
    mayVerify: true,
    submissions: [submission()],
    ...changes,
  };
}

async function open(loaded = issue()) {
  const user = userEvent.setup();
  getJson.mockResolvedValue({ issue: loaded });
  render(<RepairEvidence id={1} />);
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

test("nothing can be seen or decided before the own visit", async () => {
  await open(issue({ submissions: [hidden] }));

  expect(screen.getByText("Hidden until you visit")).toBeInTheDocument();
  expect(screen.getByText("Visit the place first")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  expect(getPhoto.mock.calls.flat()).toEqual(["/report"]);
});

test("the Officer who assigned the job may be kept out", async () => {
  await open(issue({ mayVerify: false, submissions: [hidden] }));

  expect(
    screen.getByText("Another Officer has to check this repair"),
  ).toBeInTheDocument();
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
    expect(postJson).toHaveBeenCalledWith("/officer/submissions/9/approve", {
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
              hasOwnVisit: true,
              latestFinding: "REPAIRED",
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
    expect(postJson).toHaveBeenCalledWith("/officer/submissions/9/approve", {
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
              hasOwnVisit: true,
              latestFinding: "NOT_REPAIRED",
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

test("rejecting needs a reason, and a second decision asks to reload", async () => {
  const user = await open();
  await user.click(button("Reject"));
  await user.click(dialog().getByRole("button", { name: "Reject" }));
  expect(dialog().getByText("Give a reason")).toBeInTheDocument();
  expect(postJson).not.toHaveBeenCalled();

  postJson.mockRejectedValue(
    new api.ApiError(409, "This repair is already approved."),
  );
  await user.type(dialog().getByRole("textbox"), "The edge is loose");
  await user.click(dialog().getByRole("button", { name: "Reject" }));

  expect(
    await dialog().findByText(/This repair is already approved/),
  ).toBeInTheDocument();
  expect(
    dialog().getByRole("button", { name: "Load the report again" }),
  ).toBeEnabled();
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

test("the list says which repairs are ready to decide", async () => {
  getJson.mockResolvedValue({
    visits: [
      {
        ...issue(),
        submissionId: 9,
        submittedAt: "2027-01-20T05:10:00.000Z",
        ownVisit: "FINISHED",
      },
    ],
  });
  render(<EvidenceQueue />);

  expect(await screen.findByText("Ready to decide")).toBeInTheDocument();
  expect(screen.getByText("Paused, 3 working days left")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /SMKC-000001/ })).toHaveAttribute(
    "href",
    "/evidence/1",
  );
});

test("an Admin sees the repairs that were not found", async () => {
  getJson.mockResolvedValue({
    mismatches: [
      {
        flagId: 4,
        issueId: 1,
        reference: "SMKC-000001",
        raisedAt: "2027-01-21T05:10:00.000Z",
        contractor: "Krishna Roadworks",
        officer: "Sunita Patil",
        submissionState: "REJECTED",
      },
    ],
  });
  render(<RepairMismatches />);

  await waitFor(() =>
    expect(
      screen.getByText("SMKC-000001, Krishna Roadworks"),
    ).toBeInTheDocument(),
  );
  expect(
    screen.getByText("Checked by Sunita Patil. The repair was rejected."),
  ).toBeInTheDocument();
});
