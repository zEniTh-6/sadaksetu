import {
  checkApproval,
  checkDecision,
  differsFromEarlier,
  readDecision,
  readWaiting,
  type Finding,
  type VisitFacts,
} from "../src/domain/repairDecision";

const at = (minute: number) => new Date(Date.UTC(2027, 0, 20, 10, minute));

function visit(
  id: number,
  finding: Finding | null,
  minute: number,
  changes: Partial<VisitFacts> = {},
): VisitFacts {
  return {
    id,
    finding,
    finishedAt: finding && at(minute),
    isFarAway: false,
    isLocationMissing: false,
    revisitAskedAt: null,
    revisitReason: null,
    revisitOf: null,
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
  ["a visit without a finding", [visit(1, null, 0)]],
])("with %s nothing can be decided", (_, visits) => {
  expect(statusOf(() => checkDecision(visits, 1))).toBe(409);
});

test("only the latest finding can be decided on", () => {
  const visits = [visit(1, "REPAIRED", 5), visit(2, "NOT_REPAIRED", 1)];

  expect(checkDecision(visits, 1).id).toBe(1);
  expect(statusOf(() => checkDecision(visits, 2))).toBe(409);
  expect(readDecision(visits, false)).toMatchObject({
    visitId: 1,
    finding: "REPAIRED",
  });
});

test("nothing can be decided until the visit that was asked for", () => {
  const asked = visit(1, "REPAIRED", 0, { revisitAskedAt: at(1) });

  expect(statusOf(() => checkDecision([asked], 1))).toBe(409);
  const visits = [asked, visit(2, "REPAIRED", 2)];
  expect(checkDecision(visits, 2).id).toBe(2);
});

test.each(["PARTLY_REPAIRED", "NOT_REPAIRED"] as const)(
  "%s cannot be approved",
  (finding) => {
    const visits = [visit(1, finding, 0)];

    expect(statusOf(() => checkApproval(visits, false, "Nearly"))).toBe(409);
  },
);

test.each([
  ["a far-away photo", { isFarAway: true }, false],
  ["a photo without a location", { isLocationMissing: true }, false],
  ["an open REPAIR_MISMATCH", {}, true],
])("an approval needs a reason with %s", (_, changes, hasMismatch) => {
  const visits = [visit(1, "REPAIRED", 0, changes)];

  expect(readDecision(visits, hasMismatch).needsApprovalReason).toBe(true);
  expect(statusOf(() => checkApproval(visits, hasMismatch, " "))).toBe(400);
  expect(
    statusOf(() => checkApproval(visits, hasMismatch, "Seen")),
  ).toBeUndefined();
});

test("the wait starts again only when another visit is asked for", () => {
  const first = visit(1, "REPAIRED", 5);
  const second = visit(2, "REPAIRED", 8);
  const asked = { revisitAskedAt: at(9), revisitReason: "Too dark" };

  expect(readWaiting(at(0), [])).toEqual({
    waitingFor: "VISIT",
    waitingSince: at(0),
    revisitReason: null,
    revisitId: null,
  });
  expect(readWaiting(at(0), [first, second])).toMatchObject({
    waitingFor: "DECISION",
    waitingSince: at(5),
  });
  expect(readWaiting(at(0), [first, { ...second, ...asked }])).toEqual({
    waitingFor: "VISIT",
    waitingSince: at(9),
    revisitReason: "Too dark",
    revisitId: 2,
  });
  expect(
    readWaiting(at(0), [
      first,
      { ...second, ...asked },
      visit(3, "REPAIRED", 12),
    ]),
  ).toMatchObject({ waitingFor: "DECISION", waitingSince: at(12) });
});

test("a finding differs from any earlier one that says something else", () => {
  const visits = [visit(1, "REPAIRED", 0), visit(2, null, 1)];

  expect(differsFromEarlier("REPAIRED", visits)).toBe(false);
  expect(differsFromEarlier("PARTLY_REPAIRED", visits)).toBe(true);
  expect(differsFromEarlier("REPAIRED", [])).toBe(false);
});
