import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ContractorRecord } from "@/app/(staff)/contractors/[id]/record/ContractorRecord";
import * as api from "@/lib/api";
import type { TrackRecord } from "@/lib/trackRecord";
import { figures } from "./trackRecordData";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getJson: jest.fn(),
  postJson: jest.fn(),
}));
const getJson = jest.mocked(api.getJson);
const postJson = jest.mocked(api.postJson);

const AT = "2027-01-22T05:00:00.000Z";
const record: TrackRecord = {
  contractor: { id: 7, companyName: "Krishna Roadworks" },
  months: 12,
  minCases: 5,
  recurrenceDays: 90,
  figures: figures(),
  approved: [
    {
      issueId: 1,
      reference: "SMKC-000001",
      approvedAt: AT,
      completedAt: AT,
      deadline: "2027-01-20",
      isOnTime: true,
      isExtended: true,
      rejections: [{ isPartlyRepaired: true, reason: "Edges open", at: AT }],
      outcome: "UNKNOWN",
      returns: [
        {
          type: "RECURRENCE",
          aboutId: 9,
          newReference: "SMKC-000009",
          at: AT,
          cause: null,
          reason: null,
        },
        {
          type: "DISPUTE",
          aboutId: 3,
          newReference: null,
          at: AT,
          cause: "DRAINAGE",
          reason: "Blocked drain",
        },
      ],
    },
  ],
  open: [
    {
      issueId: 2,
      reference: "SMKC-000002",
      deadline: "2027-01-10",
      isOverdue: true,
    },
  ],
  takenAwayLate: [
    {
      issueId: 3,
      reference: "SMKC-000003",
      deadline: "2027-01-05",
      endedAt: AT,
      reason: "No progress",
    },
  ],
};

beforeEach(() => {
  jest.resetAllMocks();
  getJson.mockResolvedValue({ record });
  postJson.mockResolvedValue(null);
});

const open = async (role: "OFFICER" | "ADMIN") => {
  render(<ContractorRecord id={7} role={role} />);
  await screen.findByRole("heading", { name: "Krishna Roadworks" });
};

test("an Officer reads the jobs behind the figures and corrects nothing", async () => {
  await open("OFFICER");

  expect(getJson).toHaveBeenCalledWith("/officer/contractors/7/record");
  for (const [name, href] of [
    ["SMKC-000001", "/review/1"],
    ["SMKC-000002", "/review/2"],
    ["SMKC-000003", "/review/3"],
  ]) {
    expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
  }
  expect(screen.getByText("Partly repaired: Edges open")).toBeVisible();
  expect(screen.getByText("Drainage: Blocked drain")).toBeVisible();
  expect(screen.getByText("10 Jan 2027, overdue")).toBeVisible();
  expect(screen.getByText("No progress")).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

test("an Admin adds a missing cause and corrects another", async () => {
  await open("ADMIN");
  const user = userEvent.setup();
  expect(getJson).toHaveBeenCalledWith("/admin/contractors/7/record");
  expect(screen.getByRole("link", { name: "SMKC-000001" })).toHaveAttribute(
    "href",
    "/audit-log?issue=1",
  );

  const fill = async (button: string) => {
    await user.click(screen.getByRole("button", { name: button }));
    const form = within(screen.getByRole("dialog"));
    expect(form.getByText(/The contractor reads this cause/)).toBeVisible();
    await user.selectOptions(form.getByRole("combobox"), "POOR_REPAIR");
    await user.type(form.getByRole("textbox"), "It sank");
    await user.click(form.getByRole("button", { name: "Save the cause" }));
  };
  await fill("Record the cause");
  expect(await screen.findByText("The cause is saved.")).toBeVisible();
  await fill("Correct the cause");

  const body = { cause: "POOR_REPAIR", reason: "It sank" };
  expect(postJson.mock.calls).toEqual([
    ["/admin/causes/recurrence/9", body],
    ["/admin/causes/dispute/3", body],
  ]);
});
