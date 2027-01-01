import {
  checkApproval,
  checkRejection,
  differsFromEarlier,
  readDecision,
  type Finding,
  type VisitFacts,
} from "../src/domain/repairDecision";

const ME = 1;
const OTHER = 2;

function visit(
  officerId: number,
  finding: Finding | null,
  minute: number,
  changes: Partial<VisitFacts> = {},
): VisitFacts {
  return {
    officerId,
    finding,
    finishedAt: finding && new Date(Date.UTC(2027, 0, 20, 10, minute)),
    isFarAway: false,
    isLocationMissing: false,
    ...changes,
  };
}

function statusOf(check: () => void): number | undefined {
  try {
    check();
    return undefined;
  } catch (error) {
    return (error as { status: number }).status;
  }
}

test.each([
  ["no visit", []],
  ["a visit without a finding", [visit(ME, null, 0)]],
  ["only the visit of another Officer", [visit(OTHER, "REPAIRED", 0)]],
])("with %s nothing can be decided", (_, visits) => {
  expect(statusOf(() => checkApproval(ME, visits, "Fine"))).toBe(409);
  expect(statusOf(() => checkRejection(ME, visits))).toBe(409);
});

test("the latest finding of any Officer counts for an approval", () => {
  const later = [visit(ME, "REPAIRED", 0), visit(OTHER, "NOT_REPAIRED", 1)];
  const earlier = [visit(ME, "REPAIRED", 2), visit(OTHER, "NOT_REPAIRED", 1)];
  const changed = [visit(ME, "NOT_REPAIRED", 0), visit(OTHER, "REPAIRED", 1)];

  expect(statusOf(() => checkApproval(ME, later, undefined))).toBe(409);
  expect(statusOf(() => checkRejection(ME, later))).toBeUndefined();
  expect(statusOf(() => checkApproval(ME, earlier, undefined))).toBeUndefined();
  expect(statusOf(() => checkApproval(ME, changed, undefined))).toBeUndefined();
});

test("partly repaired is not enough", () => {
  const visits = [visit(ME, "PARTLY_REPAIRED", 0)];

  expect(statusOf(() => checkApproval(ME, visits, "Nearly"))).toBe(409);
});

test.each([{ isFarAway: true }, { isLocationMissing: true }])(
  "an approval needs a reason with %j",
  (changes) => {
    const visits = [visit(ME, "REPAIRED", 0, changes)];

    expect(readDecision(ME, visits).needsApprovalReason).toBe(true);
    expect(statusOf(() => checkApproval(ME, visits, " "))).toBe(400);
    expect(statusOf(() => checkApproval(ME, visits, "Seen"))).toBeUndefined();
    expect(statusOf(() => checkRejection(ME, visits))).toBeUndefined();
  },
);

test("a finding differs from any earlier one that says something else", () => {
  const visits = [visit(OTHER, "REPAIRED", 0), visit(ME, null, 1)];

  expect(differsFromEarlier("REPAIRED", visits)).toBe(false);
  expect(differsFromEarlier("PARTLY_REPAIRED", visits)).toBe(true);
  expect(differsFromEarlier("REPAIRED", [])).toBe(false);
});
