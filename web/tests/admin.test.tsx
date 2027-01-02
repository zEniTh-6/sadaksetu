import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import AuditLogPage from "@/app/(staff)/audit-log/page";
import { AuditLog } from "@/app/(staff)/audit-log/AuditLog";
import CalendarPage from "@/app/(staff)/calendar/page";
import { PeriodList } from "@/app/(staff)/calendar/PeriodList";
import ContractorPage from "@/app/(staff)/contractors/[id]/page";
import { ContractorDetails } from "@/app/(staff)/contractors/[id]/ContractorDetails";
import { ContractorList } from "@/app/(staff)/contractors/ContractorList";
import ContractorsPage from "@/app/(staff)/contractors/page";
import { EscalationReview } from "@/app/(staff)/escalations/[id]/EscalationReview";
import EscalationPage from "@/app/(staff)/escalations/[id]/page";
import { EscalationList } from "@/app/(staff)/escalations/EscalationList";
import EscalationsPage from "@/app/(staff)/escalations/page";
import { IssueList } from "@/app/(staff)/overview/issues/IssueList";
import IssueListPage from "@/app/(staff)/overview/issues/page";
import JobListPage from "@/app/(staff)/overview/jobs/page";
import { Numbers } from "@/app/(staff)/overview/Numbers";
import OverviewPage from "@/app/(staff)/overview/page";
import StaffPage from "@/app/(staff)/staff/page";
import { StaffList } from "@/app/(staff)/staff/StaffList";
import * as api from "@/lib/api";
import type { AuditEntry } from "@/lib/auditLog";
import type { EditablePeriod } from "@/lib/calendar";
import type { ContractorAccount } from "@/lib/contractors";
import type { Escalation } from "@/lib/escalations";
import type { JobCounts, Overview } from "@/lib/overview";
import type { StaffAccount } from "@/lib/staff";
import type { User } from "@/lib/user";

jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  getJson: jest.fn(),
  postJson: jest.fn(),
  changeJson: jest.fn(),
  deleteEntry: jest.fn(),
  postForFile: jest.fn(),
  getPhoto: jest.fn(),
}));
const router = { push: jest.fn(), replace: jest.fn() };
jest.mock("next/navigation", () => ({
  useRouter: () => router,
  notFound: () => {
    throw new Error("not found");
  },
}));
let user: User;
jest.mock("@/session/SessionProvider", () => ({
  useSession: () => ({
    state: { status: "signedIn", user },
    idleMinutes: 30,
    signOut: jest.fn(),
  }),
}));

const getJson = jest.mocked(api.getJson);
const postJson = jest.mocked(api.postJson);
const changeJson = jest.mocked(api.changeJson);
const deleteEntry = jest.mocked(api.deleteEntry);
const postForFile = jest.mocked(api.postForFile);

const ADMIN: User = { id: 1, role: "ADMIN", fullName: "Meera Joshi" };
let answers: Record<string, object>;

beforeEach(() => {
  user = ADMIN;
  answers = {};
  jest.resetAllMocks();
  getJson.mockImplementation(async (path) => {
    const key = Object.keys(answers).find((start) => path.startsWith(start));
    if (!key) {
      throw new api.ApiError(404, `No answer for ${path}`);
    }
    return answers[key] as never;
  });
  postJson.mockResolvedValue({});
  changeJson.mockResolvedValue({});
  deleteEntry.mockResolvedValue();
  jest.mocked(api.getPhoto).mockResolvedValue(new Blob());
});

const click = async (name: string | RegExp, role = "button") =>
  userEvent.click(await screen.findByRole(role, { name }));
const inDialog = () => within(screen.getByRole("dialog"));
const submit = (name: string) =>
  userEvent.click(inDialog().getByRole("button", { name }));
const type = (label: string | RegExp, text: string) =>
  userEvent.type(inDialog().getByLabelText(label), text);

const params = <T extends object>(values: T) => Promise.resolve(values);

describe("an Officer", () => {
  test.each<[string, () => ReactElement | Promise<ReactElement>]>([
    ["the overview", () => <OverviewPage />],
    [
      "a list of reports",
      () =>
        IssueListPage({
          params: params({}),
          searchParams: params({ list: "REPORTED" }),
        }),
    ],
    [
      "a list of jobs",
      () =>
        JobListPage({
          params: params({}),
          searchParams: params({ list: "OPEN" }),
        }),
    ],
    [
      "the escalations",
      () => EscalationsPage({ params: params({}), searchParams: params({}) }),
    ],
    [
      "an escalation",
      () =>
        EscalationPage({
          params: params({ id: "12" }),
          searchParams: params({}),
        }),
    ],
    [
      "the audit log",
      () => AuditLogPage({ params: params({}), searchParams: params({}) }),
    ],
    ["the staff accounts", () => <StaffPage />],
    ["the contractors", () => <ContractorsPage />],
    [
      "a contractor",
      () =>
        ContractorPage({
          params: params({ id: "3" }),
          searchParams: params({}),
        }),
    ],
    ["the calendar", () => <CalendarPage />],
  ])("cannot open %s", async (_name, page) => {
    user = { id: 2, role: "OFFICER", fullName: "Sunita Patil" };
    render(await page());
    expect(router.replace).toHaveBeenCalledWith("/review");
    expect(getJson).not.toHaveBeenCalled();
  });
});

test("the menu of the Admin has every page, with the repairs first", async () => {
  answers["/admin/calendar"] = { periods: [] };
  render(<CalendarPage />);
  const menu = await screen.findByRole("navigation", { name: "Main" });
  expect(
    within(menu)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toEqual([
    "Repairs to approve",
    "Disputes",
    "Rejected, new details",
    "Overview",
    "Escalations",
    "Audit log",
    "Staff accounts",
    "Contractors",
    "Working calendar",
  ]);
});

const counts = (changes: Partial<JobCounts> = {}): JobCounts => ({
  OPEN: 0,
  NOT_STARTED: 0,
  OVERDUE: 0,
  OVERDUE_PAUSED: 0,
  SUBMITTED: 0,
  NO_OFFICER: 0,
  ...changes,
});

describe("the overview", () => {
  const empty = { count: 0, oldest: null };
  const overview: Overview = {
    statuses: {
      REPORTED: 4,
      ACKNOWLEDGED: 5,
      IN_PROGRESS: 6,
      RESOLVED: 7,
      CLOSED: 8,
    },
    queues: {
      REPORTED: { count: 4, oldest: null },
      TO_PRIORITISE: { count: 2, oldest: null },
      TO_ASSIGN: { count: 3, oldest: null },
      WAITING_VISIT: {
        count: 9,
        oldest: new Date(Date.now() - 3 * 86_400_000).toISOString(),
      },
      WAITING_RECHECK: empty,
    },
    decisions: { count: 10, oldest: null },
    disputes: { count: 11, oldest: null },
    jobs: counts({ OVERDUE: 12, OVERDUE_PAUSED: 13, NO_OFFICER: 14 }),
    officers: [
      {
        id: 2,
        fullName: "Sunita Patil",
        isActive: false,
        jobs: counts({ OPEN: 15, OVERDUE: 16 }),
      },
    ],
    contractors: [
      {
        id: 3,
        companyName: "Krishna Roadworks",
        isActive: true,
        jobs: counts({ OPEN: 17 }),
      },
    ],
  };

  test("each number opens its list", async () => {
    answers["/admin/overview"] = overview;
    render(<Numbers />);
    await screen.findByText("Late work");
    const hrefOf = (name: string | RegExp) =>
      screen.getByRole("link", { name }).getAttribute("href");

    expect(hrefOf(/^12\s*Overdue$/)).toBe("/escalations");
    expect(hrefOf(/^13\s*Deadline passed, clock paused$/)).toBe(
      "/escalations?show=paused",
    );
    expect(hrefOf(/^14\s*Jobs without/)).toBe("/overview/jobs?list=NO_OFFICER");
    expect(hrefOf(/^9\s*Repairs waiting for a visit.*since 3 days ago/)).toBe(
      "/overview/issues?list=WAITING_VISIT",
    );
    expect(hrefOf(/^10\s*Repairs waiting for a decision/)).toBe("/repairs");
    expect(hrefOf(/^11\s*Open disputes/)).toBe("/disputes");
    expect(hrefOf(/^8\s*Closed/)).toBe("/overview/issues?list=CLOSED");
    expect(hrefOf("16 overdue, Sunita Patil")).toBe(
      "/overview/jobs?list=OVERDUE&officer=2",
    );
    expect(hrefOf("17 open jobs, Krishna Roadworks")).toBe(
      "/overview/jobs?list=OPEN&contractor=3",
    );
    expect(screen.getByText("No longer active")).toBeInTheDocument();
  });

  test("says so when it cannot be loaded", async () => {
    render(<Numbers />);
    expect(
      await screen.findByText("The numbers could not be loaded"),
    ).toBeInTheDocument();
  });

  test("a list is read-only, and a report opens its history", async () => {
    answers["/admin/issues"] = {
      issues: [{ ...issue, priorityName: null, since: issue.createdAt }],
      total: 1,
      page: 1,
      pageSize: 20,
    };
    render(<IssueList list="REPORTED" />);
    const row = await screen.findByRole("link", { name: "SMKC-000012" });
    expect(row).toHaveAttribute("href", "/audit-log?issue=12");
    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Refresh"]);
  });
});

const issue = {
  id: 12,
  reference: "SMKC-000012",
  status: "IN_PROGRESS" as const,
  description: "Deep pothole",
  voice: null,
  latitude: 16.8524,
  longitude: 74.5815,
  closure: null,
  photoUrl: "/issues/12/photo",
  thumbnailUrl: "/issues/12/thumbnail",
  createdAt: "2027-01-04T05:00:00.000Z",
};

const entry: AuditEntry = {
  id: 900,
  at: "2027-01-05T05:00:00.000Z",
  actor: { id: 7, role: "CITIZEN", name: null },
  action: "ISSUE_REPORTED",
  issueId: 12,
  reference: "SMKC-000012",
  subject: { type: "ISSUE", id: 12, role: null, name: null },
  oldValue: null,
  newValue: null,
  reason: null,
  evidenceRefs: null,
};

function escalation(changes: Partial<Escalation> = {}): Escalation {
  return {
    ...issue,
    jobId: 5,
    priorityName: "Normal",
    contractor: { id: 3, companyName: "Krishna Roadworks" },
    officer: { id: 2, fullName: "Sunita Patil", isActive: true },
    deadline: "2027-01-15",
    remainingDays: -2,
    isPaused: false,
    isOverdue: true,
    isStartedLate: false,
    startedAt: null,
    phoneStartedAt: null,
    lateArrival: null,
    escalatedAt: "2027-01-16T05:00:00.000Z",
    assignedBy: "Ravi Kale",
    assignedAt: "2027-01-05T05:00:00.000Z",
    instructions: null,
    isOpen: true,
    clockEvents: [
      {
        type: "STARTED",
        at: "2027-01-05T05:00:00.000Z",
        deadline: "2027-01-15",
        reason: null,
      },
    ],
    history: [entry],
    change: null,
    ...changes,
  };
}

describe("escalations", () => {
  const seen = {
    jobId: 5,
    officerId: 2,
    deadline: "2027-01-15",
    isPaused: false,
  };
  const change = {
    today: "2027-01-20",
    defaultDeadline: "2027-01-29",
    contractors: [{ id: 4, companyName: "Warna Infra", openJobs: 1 }],
  };
  const open = (job = escalation()) => {
    answers["/admin/escalations/12"] = { issue: job };
    postJson.mockResolvedValue({ issue: job });
    render(<EscalationReview id={12} />);
    return screen.findByText("Krishna Roadworks");
  };

  test("lists overdue jobs, and the paused ones on their own", async () => {
    answers["/admin/escalations"] = {
      overdue: [escalation()],
      paused: [
        escalation({ id: 13, reference: "SMKC-000013", isPaused: true }),
      ],
    };
    render(<EscalationList />);
    expect(
      await screen.findByRole("link", { name: "SMKC-000012" }),
    ).toHaveAttribute("href", "/escalations/12");
    expect(screen.queryByText("SMKC-000013")).not.toBeInTheDocument();
    await click("Clock paused");
    expect(screen.getByText("SMKC-000013")).toBeInTheDocument();
  });

  test("shows both times of a start and of a repair that arrived late", async () => {
    const job = escalation({
      startedAt: "2027-01-10T12:30:00.000Z",
      phoneStartedAt: "2027-01-10T04:30:00.000Z",
      lateArrival: {
        takenAt: "2027-01-18T10:30:00.000Z",
        receivedAt: "2027-01-20T05:10:00.000Z",
        deadline: "2027-01-19",
      },
    });
    await open(job);
    expect(
      screen.getByText(/^On the contractor's phone: 10 Jan 2027, 10:00/),
    ).toBeVisible();
    expect(screen.getByText(/^Photographed 18 Jan 2027.*late/)).toBeVisible();
  });

  test("shows who is responsible, how late it is and the history", async () => {
    await open();
    expect(screen.getByText("Sunita Patil")).toBeInTheDocument();
    expect(screen.getByText(/by Ravi Kale/)).toBeInTheDocument();
    expect(screen.getByText("Overdue by 2 working days")).toBeInTheDocument();
    expect(screen.getByText("Report sent")).toBeInTheDocument();
    expect(screen.getByText(/Citizen 7/)).toBeInTheDocument();
  });

  test("requests action with what the page showed", async () => {
    await open();
    await click("Request action");
    await submit("Request action");
    expect(postJson).not.toHaveBeenCalled();
    expect(inDialog().getByText("Give a reason")).toBeInTheDocument();

    await type(/What should the Officer do/, "Call the contractor today");
    await submit("Request action");
    expect(postJson).toHaveBeenCalledWith(
      "/admin/escalations/12/request-action",
      { reason: "Call the contractor today", seen },
    );
    expect(
      await screen.findByText("The Officer was notified"),
    ).toBeInTheDocument();
  });

  test("offers to load the page again if the job changed", async () => {
    await open();
    postJson.mockRejectedValue(
      new api.ApiError(409, "This job changed in the meantime."),
    );
    await click("Record an intervention");
    await type(/What did you do/, "Met the contractor");
    await submit("Record an intervention");
    expect(
      await inDialog().findByRole("button", { name: "Load the report again" }),
    ).toBeInTheDocument();
  });

  test("hides the exceptional actions unless the setting allows them", async () => {
    await open();
    expect(
      screen.queryByRole("button", { name: /Extend|Reassign/ }),
    ).not.toBeInTheDocument();
  });

  test("extends only to a later day", async () => {
    await open(escalation({ deadline: "2027-02-15", change }));
    await click("Extend the deadline");
    await type("New deadline", "2027-02-15");
    await type("Reason", "Heavy rain");
    await submit("Extend the deadline");
    expect(
      inDialog().getByText("Choose a day after the current deadline"),
    ).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();
  });

  test("reassigns with a new deadline and a reason", async () => {
    await open(escalation({ change }));
    await click("Reassign the job");
    await userEvent.click(inDialog().getByLabelText(/Warna Infra/));
    await type("Reason", "No answer for two weeks");
    await submit("Reassign the job");
    expect(postJson).toHaveBeenCalledWith("/admin/escalations/12/reassign", {
      contractorId: 4,
      deadline: "2027-01-29",
      instructions: "",
      reason: "No answer for two weeks",
      seen,
    });
  });

  test("without an active Officer it points to the staff accounts", async () => {
    const officer = { id: 2, fullName: "Sunita Patil", isActive: false };
    await open(escalation({ officer }));
    expect(
      screen.queryByRole("button", { name: "Request action" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Staff accounts" }),
    ).toHaveAttribute("href", "/staff");
  });

  test("a job that is in time again has no actions", async () => {
    await open(escalation({ isOverdue: false, change }));
    expect(screen.getByText("This job is not overdue")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("the audit log", () => {
  beforeEach(() => {
    answers["/admin/audit-log"] = {
      entries: [entry],
      total: 1,
      page: 1,
      pageSize: 20,
    };
    answers["/admin/users"] = { staff };
    answers["/admin/contractors"] = { contractors: [contractor()] };
  });
  const asked = () =>
    getJson.mock.calls
      .map(([path]) => path)
      .filter((path) => path.startsWith("/admin/audit-log"));

  test("is read-only and shows a citizen as a number", async () => {
    render(<AuditLog />);
    expect(await screen.findByText("Citizen 7")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toEqual(["Show entries", "Clear filters", "Export CSV"]);
  });

  test("starts with the report of the link", async () => {
    render(<AuditLog issueId={12} />);
    await screen.findByText("Citizen 7");
    expect(asked()).toEqual(["/admin/audit-log?issue=12&page=1"]);
    expect(screen.getByLabelText("Report")).toHaveValue("SMKC-000012");
  });

  test("sends the filters", async () => {
    render(<AuditLog />);
    await screen.findByText("Citizen 7");
    await userEvent.type(screen.getByLabelText("From"), "2027-01-01");
    await userEvent.type(screen.getByLabelText("To"), "2027-01-31");
    await userEvent.selectOptions(
      screen.getByLabelText("Done by"),
      "Krishna Roadworks (Contractor)",
    );
    await userEvent.selectOptions(screen.getByLabelText("Role"), "Contractor");
    await userEvent.selectOptions(
      screen.getByLabelText("Action"),
      "Work started",
    );
    await userEvent.type(screen.getByLabelText("Report"), "smkc-000012");
    await click("Show entries");
    const query = new URLSearchParams(asked().at(-1)!.split("?")[1]);
    expect(Object.fromEntries(query)).toEqual({
      from: "2027-01-01",
      to: "2027-01-31",
      person: "30",
      role: "CONTRACTOR",
      action: "WORK_STARTED",
      issue: "12",
      page: "1",
    });
  });

  test("refuses the name of a citizen", async () => {
    render(<AuditLog />);
    await screen.findByText("Citizen 7");
    await userEvent.type(screen.getByLabelText("Citizen number"), "Asha");
    await click("Show entries");
    expect(screen.getByText("Enter a number")).toBeInTheDocument();
    expect(asked()).toHaveLength(1);
  });

  test("warns about personal details before the export", async () => {
    const save = jest
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});
    postForFile.mockResolvedValue(new Blob(["a"]));
    render(<AuditLog issueId={12} />);
    await click("Export CSV");
    expect(
      inDialog().getByText("Written reasons may contain personal details"),
    ).toBeInTheDocument();
    expect(postForFile).not.toHaveBeenCalled();
    await submit("Export");
    expect(postForFile).toHaveBeenCalledWith("/admin/audit-log/export", {
      issue: "12",
    });
    expect(save).toHaveBeenCalledTimes(1);
    save.mockRestore();
  });

  test("says so when the export is too large", async () => {
    postForFile.mockRejectedValue(
      new api.ApiError(409, "Choose a shorter period."),
    );
    render(<AuditLog />);
    await click("Export CSV");
    await submit("Export");
    expect(
      await inDialog().findByText("Choose a shorter period."),
    ).toBeInTheDocument();
  });
});

const person = (changes: Partial<StaffAccount>): StaffAccount => ({
  id: 2,
  role: "OFFICER",
  fullName: "Sunita Patil",
  phone: "9000000002",
  isActive: true,
  openJobs: 3,
  ...changes,
});
const staff = [
  person({ id: 1, role: "ADMIN", fullName: "Meera Joshi", openJobs: 0 }),
  person({}),
  person({ id: 5, role: "ADMIN", fullName: "Anil Desai", openJobs: 0 }),
  person({ id: 6, fullName: "Ravi Kale", openJobs: 0 }),
];

describe("staff accounts", () => {
  const open = async (accounts = staff) => {
    answers["/admin/users"] = { staff: accounts };
    render(<StaffList />);
    await screen.findByText("Your account");
  };

  test("the own account cannot be changed", async () => {
    await open();
    expect(
      screen.queryByRole("button", { name: /Meera Joshi/ }),
    ).not.toBeInTheDocument();
  });

  test("adds an Officer after checking each field", async () => {
    await open();
    await click("Add an account");
    await type("Full name", "Asha More");
    await type("Mobile number for signing in", "12345");
    await type("First password", "short");
    await submit("Add account");
    expect(inDialog().getByText(/10-digit/)).toBeInTheDocument();
    expect(inDialog().getByText(/^Use at least 8/)).toBeInTheDocument();
    expect(postJson).not.toHaveBeenCalled();

    await userEvent.selectOptions(inDialog().getByLabelText("Role"), "Officer");
    await userEvent.clear(
      inDialog().getByLabelText("Mobile number for signing in"),
    );
    await type("Mobile number for signing in", "9000000009");
    await type("First password", "-password-1");
    await submit("Add account");
    expect(postJson).toHaveBeenCalledWith("/admin/users", {
      role: "OFFICER",
      fullName: "Asha More",
      phone: "9000000009",
      password: "short-password-1",
    });
    expect(await screen.findByText("Account added")).toBeInTheDocument();
  });

  test("warns about open jobs, and still allows to deactivate", async () => {
    await open();
    await click("Deactivate, Sunita Patil");
    expect(
      inDialog().getByText("3 open jobs need a new responsible Officer"),
    ).toBeInTheDocument();
    expect(
      inDialog().queryByText("This is the last active Officer"),
    ).not.toBeInTheDocument();
    await submit("Deactivate");
    expect(changeJson).toHaveBeenCalledWith("PATCH", "/admin/users/2", {
      isActive: false,
    });
  });

  test("warns before the last active Officer is deactivated", async () => {
    await open([
      staff[0],
      staff[1],
      person({ id: 6, fullName: "Ravi Kale", isActive: false }),
    ]);
    await click("Deactivate, Sunita Patil");
    expect(
      inDialog().getByText("This is the last active Officer"),
    ).toBeInTheDocument();
  });

  test("shows why the last Admin cannot be deactivated", async () => {
    await open();
    const message = "At least one active Admin has to remain.";
    changeJson.mockRejectedValue(new api.ApiError(409, message));
    await click("Deactivate, Anil Desai");
    await submit("Deactivate");
    expect(await inDialog().findByText(message)).toBeInTheDocument();
  });

  test("shows a temporary password once", async () => {
    postJson.mockResolvedValue({ temporaryPassword: "abcd-2345-efgh-6789" });
    await open();
    await click("Reset password, Anil Desai");
    expect(
      inDialog().getByText(/Every other Admin is notified/),
    ).toBeInTheDocument();
    await submit("Reset password");
    expect(postJson).toHaveBeenCalledWith("/admin/users/5/reset-password");
    expect(await screen.findByText(/abcd-2345-efgh-6789/)).toBeInTheDocument();
    await click("Hide the password");
    expect(screen.queryByText(/abcd-2345/)).not.toBeInTheDocument();
  });

  test("hands over the jobs of an active Officer", async () => {
    await open();
    expect(
      screen.queryByRole("button", { name: "Hand over jobs, Ravi Kale" }),
    ).not.toBeInTheDocument();
    await click("Hand over jobs, Sunita Patil");
    expect(inDialog().queryByLabelText(/Anil Desai/)).not.toBeInTheDocument();
    await userEvent.click(inDialog().getByLabelText(/Ravi Kale/));
    await type("Reason", "On leave until Monday");
    await submit("Hand over");
    expect(postJson).toHaveBeenCalledWith("/admin/users/2/hand-over", {
      officerId: 6,
      reason: "On leave until Monday",
    });
  });
});

function contractor(
  changes: Partial<ContractorAccount> = {},
): ContractorAccount {
  return {
    id: 3,
    companyName: "Krishna Roadworks",
    contactPhone: null,
    isActive: true,
    openJobs: 0,
    account: { id: 30, fullName: "Vijay Patil", phone: "9000000030" },
    ...changes,
  };
}

describe("contractors", () => {
  const session = {
    id: 8,
    startedAt: "2027-01-10T05:00:00.000Z",
    lastUsedAt: "2027-01-12T05:00:00.000Z",
    endsAt: "2027-02-10T05:00:00.000Z",
  };
  const open = async (changes: Partial<ContractorAccount> = {}) => {
    answers["/admin/contractors/3/sessions"] = { sessions: [session] };
    answers["/admin/contractors"] = { contractors: [contractor(changes)] };
    render(<ContractorDetails id={3} />);
    await screen.findByText("Krishna Roadworks");
  };

  test("adds the company together with its account", async () => {
    answers["/admin/contractors"] = { contractors: [] };
    render(<ContractorList />);
    await click("Add a contractor");
    await type("Company name", "Warna Infra");
    await type("Name of the person who signs in", "Nita Shinde");
    await type("Mobile number for signing in", "9000000031");
    await type("First password", "password-1");
    await submit("Add contractor");
    expect(postJson).toHaveBeenCalledWith("/admin/contractors", {
      companyName: "Warna Infra",
      contactPhone: undefined,
      fullName: "Nita Shinde",
      phone: "9000000031",
      password: "password-1",
    });
  });

  test("cannot be deactivated while it has open jobs", async () => {
    await open({ openJobs: 2 });
    expect(screen.getByRole("button", { name: "Deactivate" })).toBeDisabled();
    expect(
      screen.getByText("It cannot be deactivated while it has open jobs"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the jobs" })).toHaveAttribute(
      "href",
      "/overview/jobs?list=OPEN&contractor=3",
    );
  });

  test("edits the company", async () => {
    await open();
    await click("Edit");
    await type(/Contact phone/, "9000000039");
    await submit("Save");
    expect(changeJson).toHaveBeenCalledWith("PATCH", "/admin/contractors/3", {
      companyName: "Krishna Roadworks",
      contactPhone: "9000000039",
    });
  });

  test("says that a single ended session can still work for a while", async () => {
    await open();
    await click("End this session");
    expect(inDialog().getByText(/up to 15 minutes/)).toBeInTheDocument();
    await submit("End session");
    expect(postJson).toHaveBeenCalledWith(
      "/admin/contractors/3/sessions/8/end",
    );
  });

  test("ends all sessions at once", async () => {
    await open();
    await click("End all sessions");
    expect(inDialog().getByText(/signed out at once/)).toBeInTheDocument();
    await submit("End all sessions");
    expect(postJson).toHaveBeenCalledWith(
      "/admin/contractors/3/sessions/end-all",
    );
  });
});

describe("the working calendar", () => {
  const period: EditablePeriod = {
    id: 9,
    name: "Monsoon",
    type: "RESTRICTED",
    firstDay: "2027-06-15",
    lastDay: "2027-09-15",
    appliesToHigh: true,
  };
  const open = () => {
    answers["/admin/calendar"] = { periods: [period] };
    render(<PeriodList />);
    return screen.findByText("Monsoon");
  };

  test("says that set deadlines do not move, and that paused ones do", async () => {
    await open();
    expect(
      screen.getByText(
        "Changes here do not move deadlines that are already set",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/paused deadline/)).toBeInTheDocument();
    expect(
      screen.getByText("No road work, also applies to High priority"),
    ).toBeInTheDocument();
  });

  test("adds a holiday", async () => {
    await open();
    await click("Add a period");
    await type("Name", "Republic Day");
    await userEvent.selectOptions(
      inDialog().getByLabelText("Effect on deadlines"),
      "Holiday, no work for any job",
    );
    await type("First day", "2027-01-26");
    await type("Last day", "2027-01-25");
    await submit("Add period");
    expect(
      inDialog().getByText("Must not be before the first day"),
    ).toBeInTheDocument();
    await userEvent.clear(inDialog().getByLabelText("Last day"));
    await type("Last day", "2027-01-26");
    await submit("Add period");
    expect(postJson).toHaveBeenCalledWith("/admin/calendar", {
      name: "Republic Day",
      type: "HOLIDAY",
      appliesToHigh: false,
      firstDay: "2027-01-26",
      lastDay: "2027-01-26",
    });
  });

  test("changes and deletes a period", async () => {
    await open();
    await click("Edit, Monsoon");
    await userEvent.selectOptions(
      inDialog().getByLabelText("Effect on deadlines"),
      "No road work, except for High priority",
    );
    await submit("Save");
    expect(changeJson).toHaveBeenCalledWith("PUT", "/admin/calendar/9", {
      name: "Monsoon",
      type: "RESTRICTED",
      appliesToHigh: false,
      firstDay: "2027-06-15",
      lastDay: "2027-09-15",
    });
    await click("Delete, Monsoon");
    await submit("Delete");
    expect(deleteEntry).toHaveBeenCalledWith("/admin/calendar/9");
  });
});
