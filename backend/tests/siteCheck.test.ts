import { readReviewState } from "../src/domain/siteCheck";

const now = new Date("2027-01-20T06:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
const open = { finishedAt: null, cancelledAt: null };
const state = (
  checks: Parameters<typeof readReviewState>[0],
  questions: Parameters<typeof readReviewState>[1],
) => readReviewState(checks, questions, 14, now);

test.each([
  ["a new report", [], [], "NEW"],
  ["an open check", [open], [], "CHECK_WAITING"],
  [
    "a finished check",
    [{ finishedAt: ago(1), cancelledAt: null }],
    [{ askedAt: ago(3), answeredAt: null }],
    "CHECK_DONE",
  ],
  ["a cancelled check", [{ finishedAt: null, cancelledAt: ago(1) }], [], "NEW"],
  [
    "a question after the check",
    [{ finishedAt: ago(3), cancelledAt: null }],
    [{ askedAt: ago(1), answeredAt: null }],
    "ANSWER_WAITING",
  ],
  ["an answer", [], [{ askedAt: ago(3), answeredAt: ago(1) }], "ANSWERED"],
  [
    "a question on its last day",
    [],
    [{ askedAt: ago(13.9), answeredAt: null }],
    "ANSWER_WAITING",
  ],
  [
    "a question nobody answered",
    [],
    [{ askedAt: ago(14), answeredAt: null }],
    "NO_ANSWER",
  ],
])("%s", (_name, checks, questions, expected) => {
  expect(state(checks, questions)).toBe(expected);
});
