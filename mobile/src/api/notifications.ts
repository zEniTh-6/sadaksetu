import type { ClosureType, IssueStatus } from "@sadaksetu/tokens";
import { callApi } from "./client";

export interface LateCounts {
  overdue: number;
  visits: number;
  decisions: number;
  disputes: number;
  reinspections: number;
  siteChecks: number;
}

export interface Notification {
  id: number;
  eventType: string;
  message: string | null;
  isRead: boolean;
  createdAt: string;
  // Null for a reminder, which is about many reports.
  issueId: number | null;
  issue: {
    reference: string;
    status: IssueStatus;
    closureType: ClosureType | null;
    isOwnReport: boolean;
    isOwnOpenJob: boolean;
  } | null;
  lateCounts: LateCounts | null;
  // Only for jobs that an Admin handed over.
  jobCount: number | null;
}

export type Show = "all" | "unread";

export interface Inbox {
  notifications: Notification[];
  total: number;
  unread: number;
}

export function findNotifications(show: Show, page: number): Promise<Inbox> {
  return callApi(`/me/notifications?show=${show}&page=${page}`);
}

// A message that arrives in between moves the others to the next page, so the
// same one can come back twice.
export async function findInbox(show: Show, pages: number): Promise<Inbox> {
  const parts = await Promise.all(
    Array.from({ length: pages }, (_, index) =>
      findNotifications(show, index + 1),
    ),
  );
  const all = parts.flatMap(({ notifications }) => notifications);
  return {
    ...parts[0],
    notifications: [...new Map(all.map((entry) => [entry.id, entry])).values()],
  };
}

export async function countUnread(): Promise<number> {
  const { unread } = await callApi<{ unread: number }>(
    "/me/notifications/unread-count",
  );
  return unread;
}

// Both return how many are still unread.
export async function markRead(id: number): Promise<number> {
  const { unread } = await callApi<{ unread: number }>(
    `/me/notifications/${id}/read`,
    { method: "POST" },
  );
  return unread;
}

export async function markAllRead(lastId: number): Promise<number> {
  const { unread } = await callApi<{ unread: number }>(
    "/me/notifications/read",
    { method: "POST", json: { lastId } },
  );
  return unread;
}
