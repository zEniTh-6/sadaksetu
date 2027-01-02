import type { StatusChange } from "../src/api/issues";
import { buildTimeline, closureText } from "../src/report/timeline";

const reported: StatusChange = {
  status: "REPORTED",
  reason: null,
  changedAt: "2027-01-05T06:30:00.000Z",
};
const acknowledged: StatusChange = {
  status: "ACKNOWLEDGED",
  reason: null,
  changedAt: "2027-01-06T06:30:00.000Z",
};

function outline(steps: ReturnType<typeof buildTimeline>) {
  return steps.map(({ title, state }) => [title, state]);
}

test("shows all four steps of an open report", () => {
  const steps = buildTimeline({
    status: "ACKNOWLEDGED",
    closure: null,
    timeline: [reported, acknowledged],
  });

  expect(outline(steps)).toEqual([
    ["Reported", "done"],
    ["Acknowledged", "current"],
    ["In Progress", "upcoming"],
    ["Resolved", "upcoming"],
  ]);
  expect(steps[1].at).toBe(acknowledged.changedAt);
});

test("ends a rejected report with the reason", () => {
  const steps = buildTimeline({
    status: "REPORTED",
    closure: {
      type: "REJECTED",
      reason: "This is a private road.",
      closedAt: "2027-01-07T06:30:00.000Z",
    },
    timeline: [reported],
  });

  expect(outline(steps)).toEqual([
    ["Reported", "done"],
    ["Not accepted", "closed"],
  ]);
  expect(steps[1].text).toBe("This is a private road.");
});

test("ends a withdrawn report", () => {
  const closure = {
    type: "WITHDRAWN" as const,
    reason: "Sent by mistake",
    closedAt: "2027-01-07T06:30:00.000Z",
  };
  const steps = buildTimeline({
    status: "REPORTED",
    closure,
    timeline: [reported],
  });
  expect(outline(steps)).toEqual([
    ["Reported", "done"],
    ["Withdrawn", "closed"],
  ]);
  expect(closureText(closure)).toEqual({
    title: "You withdrew this report",
    message: "Sent by mistake",
  });
});

test("uses the latest change after a reopening", () => {
  const reopened = {
    ...acknowledged,
    reason: "The repair did not hold",
    changedAt: "2027-02-01T06:30:00.000Z",
  };

  const steps = buildTimeline({
    status: "ACKNOWLEDGED",
    closure: null,
    timeline: [
      reported,
      acknowledged,
      { ...reported, status: "RESOLVED" },
      reopened,
    ],
  });

  expect(steps[1]).toMatchObject({
    at: reopened.changedAt,
    text: reopened.reason,
  });
  expect(steps[3].state).toBe("upcoming");
});
