import { otherStart } from "../src/domain/visitStart";

// 9:30 in the evening in India.
const now = new Date("2027-01-20T16:00:00Z");
const visit = (officerId: number, startedAt: string, isFinished = false) => ({
  officerId,
  startedAt: new Date(startedAt),
  finishedAt: isFinished ? now : null,
});
const today = "2027-01-20T05:00:00Z";

test.each([
  ["of today", [visit(2, today)], today],
  [
    "the latest one",
    [visit(2, today), visit(3, "2027-01-20T07:00:00Z")],
    "2027-01-20T07:00:00Z",
  ],
  ["not the own one", [visit(1, today)], null],
  ["not a finished one", [visit(2, today, true)], null],
  [
    "not one of the day before in India",
    [visit(2, "2027-01-19T18:29:00Z")],
    null,
  ],
  [
    "one just after midnight in India",
    [visit(2, "2027-01-19T18:31:00Z")],
    "2027-01-19T18:31:00Z",
  ],
])("the start of another Officer is %s", (_name, visits, expected) => {
  expect(otherStart(visits, 1, now)).toEqual(expected && new Date(expected));
});
