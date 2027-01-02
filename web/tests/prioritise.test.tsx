import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PriorityQueue } from "@/app/(staff)/prioritise/PriorityQueue";
import * as api from "@/lib/api";
import type { PriorityIssue } from "@/lib/priorities";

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

function suggestion(
  changes: Partial<PriorityIssue["suggestion"]> = {},
): PriorityIssue["suggestion"] {
  return {
    priority: "NORMAL",
    score: 36.3,
    isRaisedToMinimum: false,
    isWithoutAiRisk: true,
    usesPlaceholder: true,
    factors: [
      { type: "AI_RISK", value: null, points: 0, maxPoints: 50 },
      {
        type: "SUPPORTERS",
        value: {
          people: 200,
          newAccounts: 200,
          counted: 5,
          isLowDiversity: true,
        },
        points: 6.3,
        maxPoints: 25,
      },
      { type: "TIME_SPREAD", value: { days: 0 }, points: 0, maxPoints: 15 },
      {
        type: "SENSITIVE_PLACE",
        value: {
          name: "Placeholder school",
          type: "SCHOOL",
          distanceM: 80,
          isPlaceholder: true,
        },
        points: 30,
        maxPoints: 30,
      },
      { type: "RECURRING", value: false, points: 0, maxPoints: 20 },
    ],
    ...changes,
  };
}

function issue(changes: Partial<PriorityIssue> = {}): PriorityIssue {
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
    priority: null,
    suggestion: suggestion(),
    job: null,
    ...changes,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  jest.mocked(api.getPhoto).mockResolvedValue({} as Blob);
});

function answer(first: PriorityIssue) {
  getJson.mockResolvedValue({
    issues: [first, issue({ id: 2, reference: "SMKC-000002" })],
    priorityNames: { HIGH: "Urgent", NORMAL: "Normal", LOW: "Low" },
    page: 1,
    pageSize: 20,
    total: 2,
  });
}

async function open(first = issue()) {
  const user = userEvent.setup();
  answer(first);
  render(<PriorityQueue page={1} />);
  await user.click(await screen.findByRole("button", { name: "SMKC-000001" }));
  return user;
}

const panel = () => within(screen.getByRole("complementary"));
const select = () => panel().getByLabelText("Priority");
const reason = () => panel().getByLabelText(/^Reason/);
const save = () => panel().getByRole("button", { name: "Save priority" });

test("shows every factor with its value and points", async () => {
  await open();

  const row = (name: RegExp) =>
    within(panel().getByRole("row", { name })).getByRole("cell").textContent;
  expect(row(/AI risk.*Not available/)).toBe("0 of 50");
  expect(row(/People affected.*200 people.*Low diversity/)).toBe("6.3 of 25");
  expect(row(/Time spread/)).toBe("0 of 15");
  expect(row(/Sensitive place.*Placeholder school.*80 m/)).toBe("30 of 30");
  expect(row(/Recurring.*Not flagged/)).toBe("0 of 20");
  expect(row(/Total/)).toBe("36.3");
  expect(panel().getByText("Suggested without AI risk")).toBeInTheDocument();
  expect(panel().getByText("Uses placeholder data")).toBeInTheDocument();
});

test("leaves out the notes when they do not apply", async () => {
  await open(
    issue({
      suggestion: suggestion({
        isWithoutAiRisk: false,
        usesPlaceholder: false,
      }),
    }),
  );

  expect(panel().queryByText("Suggested without AI risk")).toBeNull();
  expect(panel().queryByText("Uses placeholder data")).toBeNull();
});

test("saves the suggested priority without a reason, once", async () => {
  const user = await open();
  postJson.mockResolvedValue({ issue: issue({ priority: "NORMAL" }) });

  await user.click(save());
  expect(select()).toBeInvalid();

  await user.selectOptions(select(), "Normal");
  expect(reason()).not.toBeRequired();
  await user.dblClick(save());

  expect(await panel().findByText("Priority saved")).toBeInTheDocument();
  expect(postJson.mock.calls).toEqual([
    [
      "/officer/issues/1/priority",
      { priority: "NORMAL", suggestedPriority: "NORMAL", reason: "" },
    ],
  ]);
});

test("another priority than suggested needs a reason", async () => {
  const user = await open();
  postJson.mockResolvedValue({ issue: issue({ priority: "HIGH" }) });

  await user.selectOptions(select(), "Urgent");
  expect(reason()).toBeRequired();
  await user.click(save());
  expect(reason()).toBeInvalid();
  expect(postJson).not.toHaveBeenCalled();

  await user.type(reason(), "Bus route");
  await user.click(save());
  expect(postJson).toHaveBeenCalledWith("/officer/issues/1/priority", {
    priority: "HIGH",
    suggestedPriority: "NORMAL",
    reason: "Bus route",
  });
});

test("changing a saved priority needs a reason", async () => {
  const user = await open(issue({ priority: "LOW" }));

  await user.selectOptions(select(), "Low");
  await user.click(save());
  expect(panel().getByText(/already has this priority/)).toBeInTheDocument();

  await user.selectOptions(select(), "Normal");
  await user.click(save());
  expect(reason()).toBeInvalid();
  expect(postJson).not.toHaveBeenCalled();
});

test("keeps the choice and the reason when the suggestion changed", async () => {
  const user = await open();
  postJson.mockRejectedValueOnce(
    new api.ApiError(
      409,
      "The suggestion changed from Normal to Urgent.",
      "SUGGESTION_CHANGED",
    ),
  );
  await user.selectOptions(select(), "Low");
  await user.type(reason(), "Quiet road");
  getJson.mockResolvedValue({
    issue: issue({ suggestion: suggestion({ priority: "HIGH", score: 56.3 }) }),
  });
  await user.click(save());

  expect(await panel().findByRole("alert")).toHaveTextContent(
    /changed from Normal to Urgent/,
  );
  expect(getJson).toHaveBeenLastCalledWith("/officer/issues/1/priority");
  expect(panel().getByText("Urgent, 56.3 points")).toBeInTheDocument();
  expect(select()).toHaveValue("LOW");
  expect(reason()).toHaveValue("Quiet road");

  postJson.mockResolvedValue({ issue: issue({ priority: "LOW" }) });
  await user.click(save());
  expect(postJson).toHaveBeenLastCalledWith("/officer/issues/1/priority", {
    priority: "LOW",
    suggestedPriority: "HIGH",
    reason: "Quiet road",
  });
});

test("another report starts with an empty form", async () => {
  const user = await open();
  await user.selectOptions(select(), "Urgent");
  await user.type(reason(), "Bus route");

  await user.click(screen.getByRole("button", { name: "SMKC-000002" }));

  expect(select()).toHaveValue("");
  expect(reason()).toHaveValue("");
});
