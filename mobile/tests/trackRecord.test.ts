import type { Figures } from "../src/api/trackRecord";
import { recordLines, returnText } from "../src/jobs/trackRecord";

const figures: Figures = {
  onTime: { isEnough: true, total: 12, onTime: 9, afterExtension: 4 },
  sentBack: {
    isEnough: true,
    total: 12,
    jobs: 3,
    notRepaired: 2,
    partlyRepaired: 2,
  },
  held: {
    isEnough: true,
    total: 7,
    held: 6,
    otherCause: 0,
    unknownCause: 2,
    tooEarly: 1,
  },
  disputes: {
    isEnough: false,
    total: 1,
    poorRepair: 1,
    otherCause: 0,
    unknownCause: 0,
  },
  openJobs: { total: 4, overdue: 2 },
  takenAwayLate: 1,
};

test("the figures have their real numbers, and say when they are too few", () => {
  expect(
    recordLines(figures).map(({ label, value, notes }) => [
      label,
      value,
      ...notes,
    ]),
  ).toEqual([
    ["On time", "9 of 12", "4 of them after an extension"],
    ["Jobs sent back", "3 of 12", "Not repaired: 2", "Partly repaired: 2"],
    [
      "Repairs that held",
      "6 of 7",
      "Came back, cause not known: 2",
      "Too early to say: 1",
    ],
    ["Disputes upheld", "Not enough data (1 case)"],
    ["Open jobs", "4", "2 overdue"],
    ["Taken away late", "1"],
  ]);
});

test("a repair that came back says why", () => {
  expect(
    returnText({
      type: "RECURRENCE",
      cause: "UTILITY_WORK",
      reason: "A new pipe",
    }),
  ).toBe("Reported again here. Utility work: A new pipe");
  expect(returnText({ type: "DISPUTE", cause: null, reason: null })).toBe(
    "SMKC reopened this repair. Cause not recorded",
  );
});
