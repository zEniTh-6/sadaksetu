import type { IconName } from "@sadaksetu/tokens";
import type { LateCounts, Notification } from "../api/notifications";
import type { Role } from "../session/session";

interface Entry {
  icon: IconName;
  title: string;
  note?: string;
  // Undefined if there is nothing to open in the app.
  path?:
    | `/my-reports/${number}`
    | `/jobs/${number}`
    | `/visits/${number}`
    | "/todays-visits";
}

interface Event {
  icon: IconName;
  title: string;
  opens?: "report" | "job" | "visit";
}

const CITIZEN_EVENTS: Record<string, Event> = {
  ISSUE_ACCEPTED: {
    icon: "verified",
    title: "Your report was accepted",
    opens: "report",
  },
  ISSUE_REJECTED: {
    icon: "error",
    title: "Your report was not accepted",
    opens: "report",
  },
  ISSUE_DUPLICATE: {
    icon: "group",
    title: "Someone had already reported this problem",
    opens: "report",
  },
  INFO_REQUESTED: {
    icon: "addPhoto",
    title: "We need more detail on your report",
    opens: "report",
  },
  WORK_STARTED: {
    icon: "assignment",
    title: "Work has started on your report",
    opens: "report",
  },
  ISSUE_RESOLVED: {
    icon: "checkCircle",
    title: "Your report is resolved",
    opens: "report",
  },
};

const CONTRACTOR_EVENTS: Record<string, Event> = {
  JOB_ASSIGNED: {
    icon: "assignment",
    title: "You have a new job",
    opens: "job",
  },
  JOB_TAKEN_AWAY: { icon: "close", title: "This job is no longer yours" },
  JOB_CANCELLED: { icon: "close", title: "This job was cancelled" },
  JOB_PRIORITY_CHANGED: {
    icon: "flag",
    title: "The priority of a job changed",
    opens: "job",
  },
  DEADLINE_PAUSED: {
    icon: "schedule",
    title: "The deadline is paused",
    opens: "job",
  },
  DEADLINE_RESUMED: {
    icon: "schedule",
    title: "The deadline runs again",
    opens: "job",
  },
  DEADLINE_CHANGED: {
    icon: "schedule",
    title: "The deadline changed",
    opens: "job",
  },
  REPAIR_APPROVED: { icon: "checkCircle", title: "Your repair was approved" },
  REPAIR_REJECTED: {
    icon: "error",
    title: "Your repair was not accepted",
    opens: "job",
  },
  REPAIR_UNFINISHED: {
    icon: "error",
    title: "The repair has to be finished",
    opens: "job",
  },
};

// Jobs are on the web dashboard only.
const OFFICER_EVENTS: Record<string, Event> = {
  WORK_STARTED: { icon: "assignment", title: "Work has started" },
  MISSED_PROGRESS: { icon: "camera", title: "No progress photo" },
  DEADLINE_MISSED: { icon: "flag", title: "Deadline missed" },
  REPAIR_SUBMITTED: {
    icon: "pinDrop",
    title: "A repair is ready for a visit",
    opens: "visit",
  },
  VISIT_ASKED: {
    icon: "pinDrop",
    title: "An Admin asked for another visit",
    opens: "visit",
  },
  VISIT_LATE: {
    icon: "schedule",
    title: "A repair is still waiting for a visit",
    opens: "visit",
  },
  REPAIR_APPROVED: {
    icon: "checkCircle",
    title: "The repair was approved",
    opens: "visit",
  },
  REPAIR_REJECTED: {
    icon: "error",
    title: "The repair was rejected",
    opens: "visit",
  },
  REPAIR_UNFINISHED: {
    icon: "error",
    title: "The repair was sent back to be finished",
    opens: "visit",
  },
};

const EVENTS: Partial<Record<Role, Record<string, Event>>> = {
  CITIZEN: CITIZEN_EVENTS,
  CONTRACTOR: CONTRACTOR_EVENTS,
  OFFICER: OFFICER_EVENTS,
};

const PATHS = {
  report: (id: number) => `/my-reports/${id}` as const,
  job: (id: number) => `/jobs/${id}` as const,
  visit: (id: number) => `/visits/${id}` as const,
};

export function inboxEntry(
  { eventType, issueId, issue, lateCounts }: Notification,
  role: Role,
): Entry {
  if (lateCounts) {
    return {
      icon: "schedule",
      title: reminderTitle(lateCounts),
      path: lateCounts.visits > 0 ? "/todays-visits" : undefined,
    };
  }
  const event = EVENTS[role]?.[eventType];
  if (!event || !issue || issueId === null) {
    return { icon: "notifications", title: "Message from SMKC" };
  }
  const { icon, title, opens } = event;
  // People who support a report cannot open the report of someone else.
  if (opens === "report" && !issue.isOwnReport) {
    return { icon, title: "A problem you support is resolved" };
  }
  if (opens === "job" && !issue.isOwnOpenJob) {
    return { icon, title, note: "This job has ended." };
  }
  return { icon, title, path: opens && PATHS[opens](issueId) };
}

function reminderTitle({ overdue, visits, decisions }: LateCounts): string {
  const count = (total: number, one: string, many: string) =>
    total === 0 ? [] : [`${total} ${total === 1 ? one : many}`];
  const parts = [
    ...count(overdue, "job overdue", "jobs overdue"),
    ...count(
      visits,
      "repair waiting for a visit",
      "repairs waiting for a visit",
    ),
    ...count(
      decisions,
      "repair waiting for a decision",
      "repairs waiting for a decision",
    ),
  ];
  return `Reminder: ${parts.join(", ")}`;
}
