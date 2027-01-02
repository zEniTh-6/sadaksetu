import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DisputeList } from "@/app/(staff)/disputes/DisputeList";
import { DisputeReview } from "@/app/(staff)/disputes/[id]/DisputeReview";
import { ReinspectionList } from "@/app/(staff)/evidence/ReinspectionList";
import * as api from "@/lib/api";
import type { CitizenAnswer, DisputeDetails } from "@/lib/disputes";
import type { RepairPhoto } from "@/lib/repairs";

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

const photo: RepairPhoto = {
  id: 1,
  capturedAt: "2027-01-23T05:00:00.000Z",
  receivedAt: "2027-01-23T05:10:00.000Z",
  latitude: 16.8624,
  longitude: 74.5815,
  accuracyM: 8,
  distanceM: 1112,
  photoUrl: "/citizen",
  thumbnailUrl: "/citizen/thumbnail",
};

function answer(changes: Partial<CitizenAnswer> = {}): CitizenAnswer {
  return {
    id: 7,
    answer: "NOT_FIXED",
    reason: "STILL_THERE",
    sentAt: "2027-01-23T05:10:00.000Z",
    photo: null,
    ...changes,
  };
}

const summary = {
  id: 1,
  reference: "SMKC-000001",
  status: "RESOLVED" as const,
  description: "Deep pothole",
  voice: null,
  latitude: 16.8524,
  longitude: 74.5815,
  closure: null,
  photoUrl: "/issues/1/photo",
  thumbnailUrl: "/issues/1/thumbnail",
  createdAt: "2027-01-04T04:45:10.000Z",
};

function issue(
  changes: Partial<DisputeDetails["dispute"]> = {},
): DisputeDetails {
  return {
    ...summary,
    priority: "HIGH",
    priorityName: "High",
    deadline: "2027-01-25",
    isPaused: false,
    isOverdue: false,
    remainingDays: 3,
    reportPhoto: { ...photo, photoUrl: "/report" },
    flags: [],
    waiting: null,
    mayVerify: true,
    submissions: [],
    dispute: {
      id: 4,
      openedAt: "2027-01-23T05:10:00.000Z",
      isOwnApproval: false,
      answerUntil: "2027-02-05T05:10:00.000Z",
      latest: { answerId: 7, visitId: null },
      waiting: {
        waitingFor: "DECISION",
        waitingSince: "2027-01-23T05:10:00.000Z",
      },
      people: [
        { fullName: "Asha Kamble", isReporter: true, answers: [answer()] },
        { fullName: "Ravi Mane", isReporter: false, answers: [] },
      ],
      decisions: [
        {
          id: 4,
          openedAt: "2027-01-23T05:10:00.000Z",
          decision: null,
          reason: null,
          decidedAt: null,
          decidedBy: null,
          reinspections: [],
        },
      ],
      ...changes,
    },
  };
}

async function open(loaded = issue()) {
  const user = userEvent.setup();
  getJson.mockResolvedValue({ issue: loaded });
  render(<DisputeReview id={1} />);
  await screen.findByRole("heading", { name: "What the citizens say" });
  return user;
}

const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));

beforeEach(() => {
  jest.resetAllMocks();
  getPhoto.mockResolvedValue({} as Blob);
});

describe("the lists", () => {
  const counts = { fixed: 1, notFixed: 2, noResponse: 3, notYet: 1 };

  test("silence is not counted as fixed", async () => {
    getJson.mockResolvedValue({
      disputes: [
        {
          ...summary,
          openedAt: "2027-01-23T05:10:00.000Z",
          counts,
          waitingFor: "VISIT",
          waitingSince: "2027-01-24T05:10:00.000Z",
        },
      ],
    });
    render(<DisputeList />);

    expect(await screen.findByText("2 not fixed")).toBeInTheDocument();
    expect(
      screen.getByText("1 fixed, 4 without an answer"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^For an Officer's check since 24 Jan 2027/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/disputes/1");
  });

  test("decided disputes show a later answer", async () => {
    const user = userEvent.setup();
    getJson.mockResolvedValueOnce({ disputes: [] }).mockResolvedValueOnce({
      disputes: [
        {
          ...summary,
          openedAt: "2027-01-23T05:10:00.000Z",
          counts,
          decision: "DISMISSED",
          decidedAt: "2027-01-24T05:10:00.000Z",
          hasLaterAnswer: true,
        },
      ],
      page: 1,
      pageSize: 20,
      total: 1,
    });
    render(<DisputeList />);
    expect(await screen.findByText("No open disputes")).toBeInTheDocument();

    await user.click(button("Decided"));

    expect(await screen.findByText("Dismissed")).toBeInTheDocument();
    expect(
      screen.getByText("“Not fixed” again after this decision"),
    ).toBeInTheDocument();
    expect(getJson).toHaveBeenLastCalledWith("/admin/disputes/decided?page=1");
  });

  test("an Officer sees what to check again", async () => {
    getJson.mockResolvedValue({
      reinspections: [
        {
          ...summary,
          reinspectionId: 5,
          reason: "Look at the edge",
          waitingSince: "2027-01-24T05:10:00.000Z",
        },
      ],
    });
    render(<ReinspectionList />);
    expect(await screen.findByText("Look at the edge")).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("href", "/evidence/1");
  });
});

test("the page shows every answer and where its photo was taken", async () => {
  await open(
    issue({
      people: [
        {
          fullName: "Asha Kamble",
          isReporter: true,
          answers: [
            answer({ id: 5, photo: { ...photo, isFarAway: true } }),
            answer({ id: 7, answer: "YES_FIXED", reason: null }),
          ],
        },
        { fullName: "Ravi Mane", isReporter: false, answers: [] },
      ],
    }),
  );

  expect(
    screen.getByText("Not fixed: Pothole still there"),
  ).toBeInTheDocument();
  expect(screen.getByText("Fixed")).toBeInTheDocument();
  expect(screen.getByText("No answer yet")).toBeInTheDocument();
  expect(
    screen.getByText("Taken far from the reported place"),
  ).toBeInTheDocument();
  expect(getPhoto).toHaveBeenCalledWith("/citizen");
});

test("the own approval gives a warning, and blocks nothing", async () => {
  await open(issue({ isOwnApproval: true }));
  expect(screen.getByRole("alert")).toHaveTextContent(
    "You approved this repair yourself",
  );
  for (const name of ["Reopen the issue", "Ask for a check", "Dismiss"]) {
    expect(button(name)).toBeEnabled();
  }
});

test("another Admin gets no warning", async () => {
  await open();
  expect(screen.queryByRole("alert")).toBeNull();
});

describe("deciding", () => {
  test("a dismissal needs a reason", async () => {
    const user = await open();
    await user.click(button("Dismiss"));
    await user.click(dialog().getByRole("button", { name: "Dismiss" }));
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({
      issue: issue({
        waiting: null,
        decisions: [
          {
            id: 4,
            openedAt: "2027-01-23T05:10:00.000Z",
            decision: "DISMISSED",
            reason: "Shadow on the photo",
            decidedAt: "2027-01-24T05:10:00.000Z",
            decidedBy: "Suresh Admin",
            reinspections: [],
          },
        ],
      }),
    });
    await user.type(
      dialog().getByRole("textbox", { name: /Reason/ }),
      "Shadow on the photo",
    );
    await user.click(dialog().getByRole("button", { name: "Dismiss" }));

    expect(postJson).toHaveBeenCalledWith("/admin/disputes/1/dismiss", {
      answerId: 7,
      visitId: null,
      reason: "Shadow on the photo",
    });
    expect(
      await screen.findByText("The dispute is dismissed."),
    ).toBeInTheDocument();
    expect(screen.getByText("Shadow on the photo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
  });

  test("a reopening says who repairs it", async () => {
    const user = await open();
    await user.click(button("Reopen the issue"));
    const submit = () =>
      user.click(dialog().getByRole("button", { name: "Reopen the issue" }));
    expect(
      dialog().getByText(/The contractor reads this cause/),
    ).toBeInTheDocument();
    await user.type(
      dialog().getByRole("textbox", { name: "Reason" }),
      "Still broken",
    );
    await submit();
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({ issue: issue() });
    await user.selectOptions(
      dialog().getByRole("combobox", { name: "Who repairs it?" }),
      "NEW_ASSIGNMENT",
    );
    await submit();
    expect(postJson).not.toHaveBeenCalled();

    await user.selectOptions(
      dialog().getByRole("combobox", { name: "Why the repair came back" }),
      "POOR_REPAIR",
    );
    await user.type(
      dialog().getByRole("textbox", { name: "Reason for this cause" }),
      "The filling sank",
    );
    await submit();
    expect(postJson).toHaveBeenCalledWith("/admin/disputes/1/reopen", {
      answerId: 7,
      visitId: null,
      reason: "Still broken",
      decision: "NEW_ASSIGNMENT",
      cause: "POOR_REPAIR",
      causeReason: "The filling sank",
    });
  });

  test("a newer answer asks to load the page again", async () => {
    const user = await open();
    postJson.mockRejectedValue(
      new api.ApiError(409, "There is a newer answer from a citizen."),
    );
    await user.click(button("Ask for a check"));
    await user.type(dialog().getByRole("textbox"), "Look again");
    await user.click(dialog().getByRole("button", { name: "Ask for a check" }));

    expect(await dialog().findByRole("alert")).toHaveTextContent(
      "There is a newer answer from a citizen.",
    );
    getJson.mockClear();
    await user.click(dialog().getByRole("button", { name: /load|reload/i }));
    expect(getJson).toHaveBeenCalledWith("/admin/disputes/1");
  });

  test("while a check is pending only a reopening is possible", async () => {
    await open(
      issue({
        waiting: {
          waitingFor: "VISIT",
          waitingSince: "2027-01-24T05:10:00.000Z",
        },
      }),
    );
    expect(button("Reopen the issue")).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Dismiss" })).toBeNull();
    expect(
      screen.getByText("An Officer still has to check this"),
    ).toBeInTheDocument();
  });
});
