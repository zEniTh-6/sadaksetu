import {
  countFigures,
  judgeRepair,
  type ApprovedJob,
  type Cause,
  type Return,
} from "../src/domain/trackRecord";

const NOW = new Date("2027-06-30T06:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const config = { months: 12, minCases: 5 };

function job(changes: Partial<ApprovedJob> = {}): ApprovedJob {
  return {
    assignmentId: 1,
    issueId: 1,
    approvedAt: ago(200),
    completedAt: ago(201),
    isOnTime: true,
    isExtended: false,
    deadline: "2026-12-20",
    rejections: [],
    returns: [],
    ...changes,
  };
}
const recurrence = (cause: Cause | null): Return => ({
  about: { type: "RECURRENCE", issueId: 9 },
  at: ago(150),
  cause,
  reason: null,
});
const dispute = (cause: Cause | null): Return => ({
  about: { type: "DISPUTE", id: 3 },
  at: ago(190),
  cause,
  reason: null,
});
const count = (approved: ApprovedJob[], rest = {}) =>
  countFigures({ approved, open: [], lost: [], ...rest }, 90, config, NOW);
const many = (length: number, changes?: Partial<ApprovedJob>) =>
  Array.from({ length }, () => job(changes));

test.each([
  ["nothing came back", [], "HELD"],
  ["poor repair", [recurrence("POOR_REPAIR")], "POOR"],
  ["utility work", [recurrence("UTILITY_WORK")], "OTHER"],
  ["a different pothole", [recurrence("DIFFERENT_POTHOLE")], "HELD"],
  ["no cause", [recurrence(null)], "UNKNOWN"],
  ["a cause that is not known", [recurrence("NOT_KNOWN")], "UNKNOWN"],
  ["an upheld dispute without a cause", [dispute(null)], "UNKNOWN"],
  ["a dispute about drainage", [dispute("DRAINAGE")], "OTHER"],
  [
    "one poor repair among others",
    [recurrence("UTILITY_WORK"), recurrence(null), dispute("POOR_REPAIR")],
    "POOR",
  ],
  [
    "one unknown among others",
    [recurrence("UTILITY_WORK"), recurrence(null)],
    "UNKNOWN",
  ],
] as const)("a repair after %s: %s", (_name, returns, outcome) => {
  expect(judgeRepair(job({ returns: [...returns] }), 90, NOW)).toBe(outcome);
});

test("a repair is judged after the recurrence period, also a bad one", () => {
  const returns = [recurrence("POOR_REPAIR")];
  expect(judgeRepair(job({ approvedAt: ago(89) }), 90, NOW)).toBe("EARLY");
  expect(judgeRepair(job({ approvedAt: ago(89), returns }), 90, NOW)).toBe(
    "EARLY",
  );
  expect(judgeRepair(job({ approvedAt: ago(90) }), 90, NOW)).toBe("HELD");
  expect(judgeRepair(job({ approvedAt: ago(89) }), 60, NOW)).toBe("HELD");
});

test("repairs that held leave out what nobody is blamed for", () => {
  const { held } = count([
    ...many(6),
    job({ returns: [recurrence("POOR_REPAIR")] }),
    job({ returns: [recurrence("UTILITY_WORK")] }),
    job({ returns: [recurrence(null)] }),
    job({ returns: [dispute("NOT_KNOWN")] }),
    job({ approvedAt: ago(10) }),
  ]);
  expect(held).toEqual({
    isEnough: true,
    total: 7,
    held: 6,
    otherCause: 1,
    unknownCause: 2,
    tooEarly: 1,
  });
});

test("a contractor with 2 jobs has not enough data", () => {
  const few = count(many(2));
  expect(few.onTime).toMatchObject({ isEnough: false, total: 2 });
  expect(few.sentBack.isEnough).toBe(false);
  expect(few.held.isEnough).toBe(false);
  expect(few.disputes.isEnough).toBe(false);
  expect(count(many(5)).onTime.isEnough).toBe(true);
});

test("on time says how many needed an extension", () => {
  const { onTime } = count([
    ...many(5),
    ...many(4, { isExtended: true }),
    job({ isOnTime: false }),
    ...many(2, { isOnTime: false, isExtended: true }),
  ]);
  expect(onTime).toEqual({
    isEnough: true,
    total: 12,
    onTime: 9,
    afterExtension: 4,
  });
});

test("sent back counts jobs and not attempts", () => {
  const rejection = (finding: "NOT_REPAIRED" | "PARTLY_REPAIRED") => ({
    finding,
    reason: "Loose",
    at: ago(210),
  });
  const { sentBack } = count([
    ...many(3),
    job({
      rejections: [rejection("NOT_REPAIRED"), rejection("NOT_REPAIRED")],
    }),
    job({
      rejections: [rejection("NOT_REPAIRED"), rejection("PARTLY_REPAIRED")],
    }),
    job({ rejections: [rejection("PARTLY_REPAIRED")] }),
  ]);
  expect(sentBack).toEqual({
    isEnough: true,
    total: 6,
    jobs: 3,
    notRepaired: 2,
    partlyRepaired: 2,
  });
});

test("only poor repair counts among the upheld disputes", () => {
  const { disputes } = count([
    ...many(2),
    job({ returns: [dispute("POOR_REPAIR")] }),
    job({ returns: [dispute("HEAVY_TRAFFIC")] }),
    job({ returns: [dispute(null), recurrence("POOR_REPAIR")] }),
  ]);
  expect(disputes).toEqual({
    isEnough: true,
    total: 5,
    poorRepair: 1,
    otherCause: 1,
    unknownCause: 1,
  });
});

test("open jobs say how many are overdue", () => {
  const open = [true, true, false, false].map((isOverdue, issueId) => ({
    issueId,
    deadline: "2027-06-20",
    isOverdue,
  }));
  expect(count([], { open }).openJobs).toEqual({ total: 4, overdue: 2 });
});
