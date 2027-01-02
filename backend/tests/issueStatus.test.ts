import type { Closure } from "../src/db/issues";
import { ROLES, type Role } from "../src/db/users";
import {
  checkClosing,
  checkStatusChange,
  ISSUE_STATUSES,
  type IssueStatus,
  type RepairFacts,
} from "../src/domain/issueStatus";
import { HttpError } from "../src/errors";

const ACTOR_ID = 5;
const CONTRACTOR_ID = 7;

const readyRepair: RepairFacts = {
  assignedContractorId: CONTRACTOR_ID,
  approvedRepair: { repairRound: 1 },
};

const rejected: Closure = {
  type: "REJECTED",
  reason: "Not a pothole",
  closedAt: new Date(),
};

function actor(role: Role) {
  const contractorId = role === "CONTRACTOR" ? CONTRACTOR_ID : null;
  return { id: ACTOR_ID, role, contractorId };
}

interface Change {
  role: Role;
  from: IssueStatus;
  to: IssueStatus;
  reason?: string;
  closure?: Closure;
  repair?: Partial<RepairFacts>;
}

// Returns the HTTP status of the refusal, or "allowed".
function resultOf(change: Change): number | "allowed" {
  return outcome(() =>
    checkStatusChange({
      actor: actor(change.role),
      issue: {
        status: change.from,
        closure: change.closure ?? null,
        repairRound: 1,
      },
      to: change.to,
      reason: "reason" in change ? change.reason : "A reason",
      repair: { ...readyRepair, ...change.repair },
    }),
  );
}

function outcome(check: () => void): number | "allowed" {
  try {
    check();
    return "allowed";
  } catch (error) {
    if (error instanceof HttpError) {
      return error.status;
    }
    throw error;
  }
}

const ALLOWED = [
  "OFFICER REPORTED ACKNOWLEDGED",
  "CONTRACTOR ACKNOWLEDGED IN_PROGRESS",
  "ADMIN IN_PROGRESS RESOLVED",
  "ADMIN RESOLVED IN_PROGRESS",
  "ADMIN RESOLVED ACKNOWLEDGED",
];

const everyChange = ROLES.flatMap((role) =>
  ISSUE_STATUSES.flatMap((from) =>
    ISSUE_STATUSES.map((to) => ({ role, from, to })),
  ),
);
const isAllowed = ({ role, from, to }: Change) =>
  ALLOWED.includes(`${role} ${from} ${to}`);

describe("status changes when all conditions are met", () => {
  test.each(everyChange.filter(isAllowed))(
    "$role may change $from to $to",
    (change) => {
      expect(resultOf(change)).toBe("allowed");
    },
  );

  test.each(everyChange.filter((change) => !isAllowed(change)))(
    "$role may not change $from to $to",
    (change) => {
      expect([403, 409]).toContain(resultOf(change));
    },
  );

  test.each(everyChange.filter(isAllowed))(
    "$role may not change a closed issue from $from to $to",
    (change) => {
      expect(resultOf({ ...change, closure: rejected })).toBe(409);
    },
  );
});

describe("conditions", () => {
  test("a contractor can never set RESOLVED", () => {
    for (const from of ISSUE_STATUSES) {
      expect(resultOf({ role: "CONTRACTOR", from, to: "RESOLVED" })).toBe(403);
    }
  });

  test("a contractor can only start a job assigned to that contractor", () => {
    const start: Change = {
      role: "CONTRACTOR",
      from: "ACKNOWLEDGED",
      to: "IN_PROGRESS",
    };

    for (const assignedContractorId of [null, CONTRACTOR_ID + 1]) {
      expect(resultOf({ ...start, repair: { assignedContractorId } })).toBe(
        403,
      );
    }
  });

  const resolve: Change = {
    role: "ADMIN",
    from: "IN_PROGRESS",
    to: "RESOLVED",
  };

  test("an admin cannot resolve without an approved repair submission", () => {
    expect(resultOf({ ...resolve, repair: { approvedRepair: null } })).toBe(
      409,
    );
  });

  test("an approval from an earlier repair round does not count", () => {
    const approvedRepair = { repairRound: 0 };

    expect(resultOf({ ...resolve, repair: { approvedRepair } })).toBe(409);
  });

  test("an officer cannot resolve, even with an approved repair", () => {
    expect(resultOf({ ...resolve, role: "OFFICER" })).toBe(403);
  });

  test.each(["IN_PROGRESS", "ACKNOWLEDGED"] as const)(
    "reopening to %s needs a reason",
    (to) => {
      for (const reason of [undefined, "", "  "]) {
        const change: Change = { role: "ADMIN", from: "RESOLVED", to, reason };
        expect(resultOf(change)).toBe(400);
      }
    },
  );
});

describe("closing", () => {
  function closing(
    role: Role,
    status: IssueStatus,
    reason = "A reason",
    closure: Closure | null = null,
    type: Closure["type"] = "REJECTED",
  ) {
    return outcome(() =>
      checkClosing(actor(role), { status, closure }, type, reason),
    );
  }

  test.each([
    ["REPORTED", "allowed"],
    ["ACKNOWLEDGED", "allowed"],
    ["IN_PROGRESS", 409],
    ["RESOLVED", 409],
  ] as const)("an officer closing a %s issue: %s", (status, expected) => {
    expect(closing("OFFICER", status)).toBe(expected);
  });

  test.each([
    ["CITIZEN", "REPORTED", "allowed"],
    ["CITIZEN", "ACKNOWLEDGED", 409],
    ["CITIZEN", "IN_PROGRESS", 409],
    ["OFFICER", "REPORTED", 403],
    ["ADMIN", "REPORTED", 403],
  ] as const)("a %s withdrawing a %s issue: %s", (role, status, expected) => {
    expect(closing(role, status, "A reason", null, "WITHDRAWN")).toBe(expected);
  });

  test("only an officer can reject", () => {
    for (const role of ["CITIZEN", "CONTRACTOR", "ADMIN"] as const) {
      expect(closing(role, "REPORTED")).toBe(403);
    }
  });

  test("needs a reason and an open issue", () => {
    expect(closing("OFFICER", "REPORTED", " ")).toBe(400);
    expect(closing("OFFICER", "REPORTED", "A reason", rejected)).toBe(409);
  });
});
