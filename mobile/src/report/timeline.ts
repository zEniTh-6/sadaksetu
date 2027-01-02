import { closurePills, type IssueStatus } from "@sadaksetu/tokens";
import type { Issue } from "../api/issues";

const STEPS: { status: IssueStatus; title: string; upcoming: string }[] = [
  { status: "REPORTED", title: "Reported", upcoming: "" },
  {
    status: "ACKNOWLEDGED",
    title: "Acknowledged",
    upcoming: "An SMKC Officer reviews the report",
  },
  {
    status: "IN_PROGRESS",
    title: "In Progress",
    upcoming: "Repair work starts",
  },
  {
    status: "RESOLVED",
    title: "Resolved",
    upcoming: "An SMKC Officer checks the repair on site",
  },
];

export interface TimelineStep {
  title: string;
  state: "done" | "current" | "upcoming" | "closed";
  at?: string;
  text?: string;
  photos?: { path: string; description: string }[];
}

export function buildTimeline(
  issue: Pick<Issue, "status" | "closure" | "timeline">,
): TimelineStep[] {
  const reached = STEPS.findIndex(({ status }) => status === issue.status);
  const steps = STEPS.map(({ status, title, upcoming }, index) => {
    if (index > reached) {
      return { title, state: "upcoming" as const, text: upcoming };
    }
    // After a reopening a status occurs twice, and the latest one counts.
    const change = issue.timeline.findLast((entry) => entry.status === status);
    return {
      title,
      state:
        index === reached && !issue.closure
          ? ("current" as const)
          : ("done" as const),
      at: change?.changedAt,
      text: change?.reason ?? undefined,
    };
  });
  if (!issue.closure) {
    return steps;
  }
  const { type, reason, closedAt } = issue.closure;
  return [
    ...steps.slice(0, reached + 1),
    {
      title: closurePills[type].label,
      state: "closed",
      at: closedAt,
      text: reason,
    },
  ];
}

export function closureText({ type, reason }: NonNullable<Issue["closure"]>): {
  title: string;
  message: string;
} {
  switch (type) {
    case "REJECTED":
      return { title: "Why this report was not accepted", message: reason };
    case "DUPLICATE":
      return {
        title: "This problem was already reported",
        message: `An SMKC Officer joined your report with an earlier one: ${reason}`,
      };
    case "WITHDRAWN":
      return { title: "You withdrew this report", message: reason };
  }
}
