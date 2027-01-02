import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AssignReport } from "@/app/(staff)/assign/[id]/AssignReport";
import { AssignQueue } from "@/app/(staff)/assign/AssignQueue";
import * as api from "@/lib/api";
import { figures, fewFigures } from "./trackRecordData";
import type { AssignIssue, Job } from "@/lib/assignments";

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

const holiday = {
  id: 1,
  name: "Republic Day",
  type: "HOLIDAY" as const,
  firstDay: "2027-01-26",
  lastDay: "2027-01-26",
};
const monsoon = {
  id: 2,
  name: "Monsoon",
  type: "RESTRICTED" as const,
  firstDay: "2027-06-01",
  lastDay: "2027-09-30",
};

function job(changes: Partial<Job> = {}): Job {
  return {
    id: 5,
    contractor: { id: 7, companyName: "Krishna Roadworks", contactPhone: null },
    instructions: "Use hot mix",
    assignedAt: "2027-01-22T05:00:00.000Z",
    startedAt: null,
    phoneStartedAt: null,
    deadline: "2027-02-01",
    isPaused: false,
    remainingDays: 6,
    isOverdue: false,
    isStartedLate: false,
    suggestedDeadline: null,
    submissions: [],
    events: [
      {
        type: "STARTED",
        at: "2027-01-22T05:00:00.000Z",
        deadline: "2027-02-01",
        reason: null,
      },
    ],
    ...changes,
  };
}

function issue(changes: Partial<AssignIssue> = {}): AssignIssue {
  return {
    id: 1,
    reference: "SMKC-000001",
    status: "ACKNOWLEDGED",
    description: "Deep pothole",
    voice: null,
    latitude: 16.862,
    longitude: 74.572,
    closure: null,
    photoUrl: "/issues/1/photo",
    thumbnailUrl: "/issues/1/thumbnail",
    createdAt: "2027-01-04T04:45:10.000Z",
    supportCount: 3,
    priority: "NORMAL",
    today: "2027-01-23",
    defaultDeadline: {
      deadline: "2027-02-01",
      workingDays: 7,
      skipped: [holiday],
    },
    restrictedPeriods: [monsoon],
    job: null,
    earlierJobs: [],
    ...changes,
  };
}

function answer(loaded: AssignIssue) {
  getJson.mockImplementation(async (path) =>
    path === "/officer/contractors"
      ? {
          contractors: [
            {
              id: 7,
              companyName: "Krishna Roadworks",
              contactPhone: null,
              openJobs: 1,
              figures: figures(),
            },
            {
              id: 8,
              companyName: "Warana Infra",
              contactPhone: null,
              openJobs: 0,
              figures: fewFigures,
            },
          ],
        }
      : {
          issue: loaded,
          priorityNames: { HIGH: "High", NORMAL: "Normal", LOW: "Low" },
        },
  );
}

async function open(loaded = issue()) {
  const user = userEvent.setup();
  answer(loaded);
  render(<AssignReport id={1} />);
  await screen.findByRole("heading", { name: "Details" });
  return user;
}

const field = (name: string | RegExp) => screen.getByLabelText(name);
const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => within(screen.getByRole("dialog"));

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(api.getPhoto).mockResolvedValue({} as Blob);
});

describe("assigning", () => {
  test("starts with the default deadline and names what was skipped", async () => {
    await open();

    expect(field("Deadline")).toHaveValue("2027-02-01");
    expect(
      screen.getByText("Default: 1 Feb 2027, 7 working days after today"),
    ).toBeInTheDocument();
    expect(screen.getByText("Republic Day (26 Jan 2027)")).toBeInTheDocument();
    expect(screen.getByLabelText(/Krishna Roadworks/)).toBeEnabled();
    expect(screen.queryByLabelText("Reason")).toBeNull();
  });

  test("shows the figures of each contractor and blocks nobody", async () => {
    const user = await open();
    const krishna = within(field(/Krishna/).closest("label")!);
    for (const text of [
      "9 of 12, 4 of them after an extension",
      "3 of 12, not repaired: 2, partly repaired: 1",
      "6 of 7, came back, cause not known: 2, came back for another cause: 1, too early to say: 2",
      "1 of 12, cause not recorded: 1",
      "4, 2 overdue",
    ]) {
      expect(krishna.getByText(text)).toBeInTheDocument();
    }
    const warana = within(field(/Warana/).closest("label")!);
    expect(warana.getAllByText("Not enough data (2 cases)")).toHaveLength(4);
    expect(
      screen.getByRole("link", { name: "Track record of Krishna Roadworks" }),
    ).toHaveAttribute("href", "/contractors/7/record");

    postJson.mockResolvedValue({ issue: issue({ job: job() }) });
    await user.click(field(/Krishna/));
    await user.click(button("Assign and notify"));
    expect(postJson).toHaveBeenCalledTimes(1);
  });

  test("needs a contractor and sends the job once", async () => {
    const user = await open();
    await user.click(button("Assign and notify"));
    expect(screen.getByText("Choose a contractor")).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({ issue: issue({ job: job() }) });
    await user.click(field(/Warana/));
    await user.type(field("Instructions (optional)"), "Use hot mix");
    answer(issue({ job: job() }));
    await user.dblClick(button("Assign and notify"));

    expect(
      await screen.findByText(/The contractor was notified/),
    ).toBeInTheDocument();
    expect(postJson.mock.calls).toEqual([
      [
        "/officer/issues/1/assign",
        {
          contractorId: 8,
          deadline: "2027-02-01",
          instructions: "Use hot mix",
        },
      ],
    ]);
    expect(await screen.findByText("Current job")).toBeInTheDocument();
  });

  test("refuses an empty or past deadline", async () => {
    const user = await open();
    await user.click(field(/Warana/));
    for (const [day, message] of [
      ["", "Choose a date"],
      ["2027-01-22", "The deadline must not be in the past"],
    ]) {
      await user.clear(field("Deadline"));
      if (day) {
        await user.type(field("Deadline"), day);
      }
      await user.click(button("Assign and notify"));
      expect(screen.getByText(message)).toBeInTheDocument();
    }
    expect(postJson).not.toHaveBeenCalled();
  });

  test("keeps the form when saving fails", async () => {
    const user = await open();
    postJson.mockRejectedValue(
      new api.ApiError(409, "This issue is already assigned."),
    );
    await user.click(field(/Warana/));
    await user.type(field("Instructions (optional)"), "Use hot mix");
    await user.click(button("Assign and notify"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /already assigned/,
    );
    expect(field("Instructions (optional)")).toHaveValue("Use hot mix");
  });

  test.each([
    ["HIGH", 1],
    ["NORMAL", 0],
  ] as const)(
    "a %s job in the monsoon: %i warnings",
    async (priority, shown) => {
      const user = await open(issue({ priority }));
      await user.clear(field("Deadline"));
      await user.type(field("Deadline"), "2027-06-15");

      expect(screen.queryAllByText(/period without road work/)).toHaveLength(
        shown,
      );
    },
  );

  test("asks for a priority first", async () => {
    const user = userEvent.setup();
    answer(issue({ priority: null, defaultDeadline: null }));
    render(<AssignReport id={1} />);

    await user.click(await screen.findByRole("button", { name: "Prioritise" }));
    expect(router.push).toHaveBeenCalledWith("/prioritise");
  });
});

describe("an assigned report", () => {
  test("can be reassigned to another contractor with a reason", async () => {
    const user = await open(issue({ job: job() }));
    expect(screen.queryByLabelText(/Krishna Roadworks/)).toBeNull();
    await user.click(field(/Warana/));
    await user.click(button("Reassign and notify"));
    expect(screen.getByText("Give a reason")).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({ issue: issue({ job: job() }) });
    await user.type(field("Reason"), "Too slow");
    await user.click(button("Reassign and notify"));
    await waitFor(() =>
      expect(postJson).toHaveBeenCalledWith("/officer/issues/1/reassign", {
        contractorId: 8,
        deadline: "2027-02-01",
        instructions: "Use hot mix",
        reason: "Too slow",
      }),
    );
  });

  test("shows a new default deadline and offers it in the form", async () => {
    const user = await open(
      issue({ job: job({ suggestedDeadline: "2027-01-27" }) }),
    );
    expect(
      screen.getByText("Default deadline for the new priority: 27 Jan 2027"),
    ).toBeInTheDocument();
    await user.click(button("Change deadline"));

    expect(dialog().getByLabelText("New deadline")).toHaveValue("2027-01-27");
    await user.click(dialog().getByRole("button", { name: "Change deadline" }));
    expect(dialog().getByText("Give a reason")).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();

    postJson.mockResolvedValue({
      issue: issue({ job: job({ deadline: "2027-01-27" }) }),
    });
    await user.type(dialog().getByLabelText("Reason"), "Bus route");
    await user.click(dialog().getByRole("button", { name: "Change deadline" }));
    expect(await screen.findByText(/Deadline changed/)).toBeInTheDocument();
    expect(postJson).toHaveBeenCalledWith("/officer/issues/1/deadline", {
      deadline: "2027-01-27",
      reason: "Bus route",
    });
  });

  test("can be paused with a reason, and then only resumed", async () => {
    const user = await open(issue({ job: job() }));
    await user.click(button("Pause"));
    await user.click(dialog().getByRole("button", { name: "Pause" }));
    expect(dialog().getByText("Give a reason")).toBeInTheDocument();

    postJson.mockResolvedValue({
      issue: issue({ job: job({ isPaused: true }) }),
    });
    await user.type(dialog().getByLabelText("Reason"), "Water pipe");
    await user.click(dialog().getByRole("button", { name: "Pause" }));

    expect(
      await screen.findByText("Paused, 6 working days left"),
    ).toBeInTheDocument();
    expect(postJson).toHaveBeenCalledWith("/officer/issues/1/deadline/pause", {
      reason: "Water pipe",
    });
    expect(
      screen.queryByRole("button", { name: "Change deadline" }),
    ).toBeNull();
    expect(button("Resume")).toBeEnabled();
  });

  test("shows the earlier jobs", async () => {
    await open(
      issue({
        job: job({ isOverdue: true, remainingDays: -2 }),
        earlierJobs: [
          {
            ...job({ id: 4 }),
            contractor: {
              id: 8,
              companyName: "Warana Infra",
              contactPhone: null,
            },
            endedAt: "2027-01-22T05:00:00.000Z",
            endReason: "Machine broke down",
          },
        ],
      }),
    );

    expect(screen.getByText("Overdue by 2 working days")).toBeInTheDocument();
    expect(screen.getByText("Earlier jobs")).toBeInTheDocument();
    expect(screen.getByText("Machine broke down")).toBeInTheDocument();
  });
});

test("the list shows the contractor and the deadline", async () => {
  getJson.mockResolvedValue({
    issues: [issue(), issue({ id: 2, reference: "SMKC-000002", job: job() })],
    priorityNames: { HIGH: "High", NORMAL: "Normal", LOW: "Low" },
    page: 1,
    pageSize: 20,
    total: 2,
  });
  render(<AssignQueue page={1} />);

  const first = await screen.findByRole("row", { name: /SMKC-000001/ });
  expect(first).toHaveTextContent("Not assigned");
  const second = screen.getByRole("row", { name: /SMKC-000002/ });
  expect(second).toHaveTextContent(/Krishna Roadworks.*1 Feb 2027.*6 working/);
  expect(within(second).getByRole("link")).toHaveAttribute(
    "href",
    "/assign/2?page=1",
  );
});
