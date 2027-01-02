import type { ClosureType, IconName, IssueStatus } from "@sadaksetu/tokens";
import { messages } from "@/messages";
import { getJson, postJson } from "./api";
import type { User } from "./user";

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
  } | null;
  lateCounts: LateCounts | null;
  // Only for jobs that were handed over.
  jobCount: number | null;
}

export type Show = "all" | "unread";

export interface NotificationPage {
  notifications: Notification[];
  page: number;
  pageSize: number;
  total: number;
  unread: number;
}

export function getNotifications(
  show: Show,
  page: number,
): Promise<NotificationPage> {
  return getJson(`/me/notifications?show=${show}&page=${page}`);
}

export async function getUnreadCount(): Promise<number> {
  return (await getJson<{ unread: number }>("/me/notifications/unread-count"))
    .unread;
}

// Both return how many are still unread.
export async function markRead(id: number): Promise<number> {
  return (await postJson<{ unread: number }>(`/me/notifications/${id}/read`))
    .unread;
}

export async function markAllRead(lastId: number): Promise<number> {
  return (
    await postJson<{ unread: number }>("/me/notifications/read", { lastId })
  ).unread;
}

interface Entry {
  icon: IconName;
  title: string;
  links: { label: string; href: string }[];
}

type Page = "job" | "repair" | "dispute" | "reinspection" | "report";
type Event = { icon: IconName; title: string };
type Issue = NonNullable<Notification["issue"]>;

const { inbox } = messages;

const EVENTS: Record<string, Event & { page: Page }> = {
  WORK_STARTED: { icon: "assignment", title: inbox.workStarted, page: "job" },
  MISSED_PROGRESS: {
    icon: "camera",
    title: inbox.missedProgress,
    page: "job",
  },
  DEADLINE_MISSED: {
    icon: "flag",
    title: inbox.deadlineMissed,
    page: "job",
  },
  REPAIR_SUBMITTED: {
    icon: "pinDrop",
    title: inbox.repairSubmitted,
    page: "repair",
  },
  VISIT_ASKED: { icon: "pinDrop", title: inbox.visitAsked, page: "repair" },
  VISIT_LATE: { icon: "schedule", title: inbox.visitLate, page: "repair" },
  REPAIR_CHECKED: {
    icon: "gavel",
    title: inbox.findingReady,
    page: "repair",
  },
  DECISION_LATE: {
    icon: "schedule",
    title: inbox.decisionLate,
    page: "repair",
  },
  REPAIR_APPROVED: {
    icon: "checkCircle",
    title: inbox.repairApproved,
    page: "repair",
  },
  REPAIR_REJECTED: {
    icon: "error",
    title: inbox.repairRejected,
    page: "repair",
  },
  REPAIR_UNFINISHED: {
    icon: "error",
    title: inbox.repairUnfinished,
    page: "repair",
  },
  DISPUTE_OPENED: { icon: "flag", title: inbox.disputeOpened, page: "dispute" },
  REINSPECTION_DONE: {
    icon: "gavel",
    title: inbox.reinspectionDone,
    page: "dispute",
  },
  OFFICER_NEEDED: {
    icon: "error",
    title: inbox.officerNeeded,
    page: "dispute",
  },
  REINSPECTION_ASKED: {
    icon: "pinDrop",
    title: inbox.reinspectionAsked,
    page: "reinspection",
  },
  REINSPECTION_CANCELLED: {
    icon: "pinDrop",
    title: inbox.reinspectionCancelled,
    page: "job",
  },
  SITE_CHECK_DONE: {
    icon: "pinDrop",
    title: inbox.siteCheckDone,
    page: "report",
  },
  SITE_CHECK_CANCELLED: {
    icon: "pinDrop",
    title: inbox.siteCheckCancelled,
    page: "report",
  },
  DETAIL_ADDED: { icon: "inbox", title: inbox.detailAdded, page: "report" },
  REJECTION_UNDONE: {
    icon: "history",
    title: inbox.rejectionUndone,
    page: "report",
  },
  REJECTION_KEPT: {
    icon: "gavel",
    title: inbox.rejectionKept,
    page: "report",
  },
  JOB_REOPENED: { icon: "assignment", title: inbox.jobReopened, page: "job" },
  ACTION_REQUESTED: {
    icon: "flag",
    title: inbox.actionRequested,
    page: "job",
  },
  ADMIN_MOVED_DEADLINE: {
    icon: "schedule",
    title: inbox.adminMovedDeadline,
    page: "job",
  },
  ADMIN_REASSIGNED: {
    icon: "assignment",
    title: inbox.adminReassigned,
    page: "job",
  },
};

export function describe(
  { eventType, issueId, issue, lateCounts, jobCount }: Notification,
  role: User["role"],
): Entry {
  const isAdmin = role === "ADMIN";
  if (lateCounts) {
    return {
      icon: "schedule",
      title: inbox.reminder,
      links: reminderLinks(lateCounts, isAdmin),
    };
  }
  if (eventType === "JOBS_HANDED_OVER" && jobCount !== null) {
    return {
      icon: "assignment",
      title: inbox.jobsHandedOver(jobCount),
      links: [{ label: inbox.openJobs, href: "/assign" }],
    };
  }
  if (eventType === "ADMIN_PASSWORD_RESET") {
    return {
      icon: "badge",
      title: inbox.adminPasswordReset,
      links: [{ label: inbox.openStaff, href: "/staff" }],
    };
  }
  if (eventType === "AI_UNAVAILABLE") {
    return { icon: "error", title: inbox.aiUnavailable, links: [] };
  }
  const event = EVENTS[eventType];
  if (!event || !issue || issueId === null) {
    return { icon: "notifications", title: inbox.other, links: [] };
  }
  const { icon, title, page } = event;
  return { icon, title, links: [pageLink(page, issueId, issue, isAdmin)] };
}

function pageLink(
  page: Page,
  issueId: number,
  { status, closureType }: Issue,
  isAdmin: boolean,
) {
  if (page === "dispute") {
    return { label: inbox.openDispute, href: `/disputes/${issueId}` };
  }
  if (page === "report") {
    const list = isAdmin ? "/rejections" : "/review";
    return { label: inbox.openReport, href: `${list}/${issueId}` };
  }
  if (page === "reinspection") {
    return { label: inbox.openReinspections, href: "/evidence" };
  }
  if (page === "repair") {
    const list = isAdmin ? "/repairs" : "/evidence";
    return { label: inbox.openRepair, href: `${list}/${issueId}` };
  }
  if (isAdmin) {
    return { label: inbox.openJob, href: `/escalations/${issueId}` };
  }
  // The page of a job is only for issues that are still open.
  return closureType || status === "RESOLVED"
    ? { label: inbox.openReport, href: `/review/${issueId}` }
    : { label: inbox.openJob, href: `/assign/${issueId}` };
}

function reminderLinks(
  {
    overdue,
    visits,
    decisions,
    disputes,
    reinspections,
    siteChecks,
  }: LateCounts,
  isAdmin: boolean,
) {
  return [
    {
      count: overdue,
      label: inbox.overdue(overdue),
      href: isAdmin ? "/escalations" : "/assign",
    },
    { count: visits, label: inbox.visits(visits), href: "/evidence" },
    { count: decisions, label: inbox.decisions(decisions), href: "/repairs" },
    { count: disputes, label: inbox.disputes(disputes), href: "/disputes" },
    {
      count: reinspections,
      label: inbox.reinspections(reinspections),
      href: "/evidence",
    },
    {
      count: siteChecks,
      label: inbox.siteChecks(siteChecks),
      href: "/review",
    },
  ]
    .filter(({ count }) => count > 0)
    .map(({ label, href }) => ({ label, href }));
}
