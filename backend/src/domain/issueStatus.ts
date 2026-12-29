export const ISSUE_STATUSES = [
  "REPORTED",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "RESOLVED",
] as const;

export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const FIRST_STATUS: IssueStatus = "REPORTED";

// A rejected or duplicate issue keeps its status, so the closure counts too.
export function isActive(issue: {
  status: IssueStatus;
  closure: object | null;
}): boolean {
  return issue.status !== "RESOLVED" && issue.closure === null;
}
