import { getJson, postJson } from "./api";
import type { Job } from "./assignments";
import type { IssueSummary } from "./issues";

export type Priority = "HIGH" | "NORMAL" | "LOW";

export interface SensitivePlace {
  name: string;
  type: "SCHOOL" | "HOSPITAL" | "MAJOR_ROAD";
  distanceM: number;
  isPlaceholder: boolean;
}

export type PriorityFactor = { points: number; maxPoints: number } & (
  | { type: "AI_RISK"; value: number | null }
  | {
      type: "SUPPORTERS";
      value: {
        people: number;
        newAccounts: number;
        counted: number;
        isLowDiversity: boolean;
      };
    }
  | { type: "TIME_SPREAD"; value: { days: number } }
  | { type: "SENSITIVE_PLACE"; value: SensitivePlace | null }
  | { type: "RECURRING"; value: boolean }
);

export interface PrioritySuggestion {
  priority: Priority;
  score: number;
  isRaisedToMinimum: boolean;
  isWithoutAiRisk: boolean;
  usesPlaceholder: boolean;
  factors: PriorityFactor[];
}

export interface PriorityIssue extends IssueSummary {
  priority: Priority | null;
  suggestion: PrioritySuggestion;
  // The open job, if a contractor already has one.
  job: Job | null;
}

export type PriorityNames = Record<Priority, string>;

export interface PriorityList {
  issues: PriorityIssue[];
  priorityNames: PriorityNames;
  page: number;
  pageSize: number;
  total: number;
}

export function getPriorities(page: number): Promise<PriorityList> {
  return getJson(`/officer/priorities?page=${page}`);
}

export async function getPriority(id: number): Promise<PriorityIssue> {
  const { issue } = await getJson<{ issue: PriorityIssue }>(
    `/officer/issues/${id}/priority`,
  );
  return issue;
}

export async function setPriority(
  id: number,
  priority: Priority,
  suggestedPriority: Priority,
  reason: string,
): Promise<PriorityIssue> {
  const { issue } = await postJson<{ issue: PriorityIssue }>(
    `/officer/issues/${id}/priority`,
    { priority, suggestedPriority, reason },
  );
  return issue;
}
