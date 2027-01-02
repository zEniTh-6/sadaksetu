import {
  correctedTime,
  findTimeProblem,
  progressDay,
} from "../src/domain/phoneTime";

const config = { clockLimitMinutes: 10, ageLimitHours: 72 };
const receivedAt = new Date("2027-01-06T06:00:00Z");
const before = (hours: number, minutes = 0) =>
  new Date(receivedAt.getTime() - hours * 3_600_000 - minutes * 60_000);

test("the clock difference is taken out, and the phone's time stays", () => {
  // The phone is two hours ahead.
  const at = before(3);
  const deviceTime = before(-2);

  expect(correctedTime({ at, deviceTime, receivedAt })).toEqual(before(5));
  expect(correctedTime({ at, deviceTime: null, receivedAt })).toEqual(at);
});

test.each([
  ["sent at once", before(0, 1), before(0), null],
  ["sent after two days without signal", before(48), before(0), null],
  ["a clock that is 9 minutes wrong", before(0, 9), before(0, 9), null],
  ["a slow clock", before(1, 25), before(0, 25), /25 minutes behind/],
  ["a fast clock", before(-3), before(-3), /3 hours ahead/],
  ["older than 72 hours", before(96), before(0), /arrived 4 days after/],
  ["taken after it was sent", before(-1), before(0), /clock was changed/],
  ["in the future, without a clock", before(-1), undefined, /future/],
])("%s", (_case, at, deviceTime, problem) => {
  const found = findTimeProblem({ at, deviceTime, receivedAt }, config);
  if (problem === null) {
    expect(found).toBeNull();
  } else {
    expect(found).toMatch(problem);
  }
});

test.each([
  ["the day it was taken", before(24), "2027-01-05"],
  ["not before the start", before(72), "2027-01-04"],
  ["not in the future", before(-48), "2027-01-06"],
])("a progress photo counts for %s", (_case, takenAt, day) => {
  const startedAt = new Date("2027-01-04T05:00:00Z");
  expect(progressDay(takenAt, startedAt, receivedAt)).toBe(day);
});
