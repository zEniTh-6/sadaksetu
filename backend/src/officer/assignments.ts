import type { Connection } from "oracledb";
import type { DeadlineConfig } from "../config";
import {
  endAssignment,
  findOpenAssignment,
  insertAssignment,
  insertDeadlineEvent,
  type Assignment,
} from "../db/assignments";
import { insertAuditEntry, type AuditAction } from "../db/auditLog";
import { findCalendarPeriods } from "../db/calendarPeriods";
import { lockContractor } from "../db/contractors";
import { lockIssue, type Issue } from "../db/issues";
import {
  insertNotification,
  type NotificationEvent,
} from "../db/notifications";
import { withTransaction } from "../db/pool";
import type { User } from "../db/users";
import {
  currentPause,
  deadlineAfterResume,
  type DeadlineEventType,
  type PauseCause,
} from "../domain/deadlineClock";
import type { Priority } from "../domain/priority";
import {
  addWorkingDays,
  dayInCity,
  type CalendarPeriod,
  type Day,
  type WorkCalendar,
} from "../domain/workingDays";
import { HttpError } from "../errors";
import { clearEscalation, clearEscalationIfMoved } from "../issues/systemFlags";

export interface NewJob {
  contractorId: number;
  deadline: Day;
  instructions?: string;
}

// An Admin may step in for an overdue job. This runs while the job is locked,
// and throws if the Admin may not.
export interface AdminCheck {
  (issue: Issue, job: Assignment, calendar: WorkCalendar): void;
}

export async function loadCalendar(
  connection: Connection,
  config: DeadlineConfig,
): Promise<WorkCalendar> {
  return {
    weeklyDaysOff: config.weeklyDaysOff,
    periods: await findCalendarPeriods(connection),
  };
}

export function defaultDeadline(
  priority: Priority,
  config: DeadlineConfig,
  calendar: WorkCalendar,
): { day: Day; skipped: CalendarPeriod[] } {
  const found = addWorkingDays(
    dayInCity(new Date()),
    config.workingDays[priority],
    priority,
    calendar,
  );
  return found ?? noWorkingDay();
}

export async function assignIssue(
  officer: User,
  issueId: number,
  job: NewJob,
  config: DeadlineConfig,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockAssignable(connection, issueId);
    if (issue.status !== "ACKNOWLEDGED") {
      throw new HttpError(409, "Only an acknowledged issue can be assigned.");
    }
    if (!issue.priority) {
      throw new HttpError(409, "Set a priority before assigning this issue.");
    }
    if (await findOpenAssignment(connection, issueId)) {
      throw new HttpError(409, "This issue is already assigned.");
    }
    await startJob(connection, officer, issue, issue.priority, job, config);
  });
}

export async function reassignIssue(
  actor: User,
  issueId: number,
  { reason, ...job }: NewJob & { reason: string },
  config: DeadlineConfig,
  adminCheck?: AdminCheck,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockAssignable(connection, issueId);
    const current = await requireOpenAssignment(connection, issueId);
    adminCheck?.(issue, current, await loadCalendar(connection, config));
    refuseWaitingRepair(current);
    if (current.contractor.id === job.contractorId) {
      throw new HttpError(409, "This contractor already has the job.");
    }
    await endAssignment(connection, current.id, reason);
    await clearEscalation(
      connection,
      current,
      "The job went to another contractor",
    );
    await insertNotification(connection, {
      userId: current.contractor.userId,
      issueId,
      eventType: "JOB_TAKEN_AWAY",
      message: reason,
    });
    await startJob(connection, actor, issue, issue.priority!, job, config, {
      companyName: current.contractor.companyName,
      reason,
      officerId: adminCheck && current.officerId,
    });
    if (adminCheck) {
      await insertNotification(connection, {
        userId: current.officerId,
        issueId,
        eventType: "ADMIN_REASSIGNED",
        message: reason,
      });
    }
  });
}

// The same contractor does a disputed repair again. The Officer who was
// responsible stays so.
export async function reopenJob(
  connection: Connection,
  admin: User,
  issue: Issue,
  previous: Assignment,
  reason: string,
  config: DeadlineConfig,
): Promise<void> {
  const priority = issue.priority!;
  const calendar = await loadCalendar(connection, config);
  await startJob(
    connection,
    admin,
    issue,
    priority,
    {
      contractorId: previous.contractor.id,
      deadline: defaultDeadline(priority, config, calendar).day,
      instructions: previous.instructions ?? undefined,
    },
    config,
    {
      reason,
      assignedBy: previous.assignedBy,
      officerId: previous.officerId,
      isReopened: true,
    },
  );
}

async function startJob(
  connection: Connection,
  actor: User,
  issue: Issue,
  priority: Priority,
  job: NewJob,
  config: DeadlineConfig,
  before?: {
    reason: string;
    assignedBy?: number;
    officerId?: number;
    companyName?: string;
    isReopened?: boolean;
  },
): Promise<void> {
  refusePast(job.deadline);
  const contractor = await lockContractor(connection, job.contractorId);
  if (!contractor?.isActive) {
    throw new HttpError(409, "This contractor is not active.");
  }
  const calendar = await loadCalendar(connection, config);
  const assignmentId = await insertAssignment(connection, {
    issueId: issue.id,
    contractorId: contractor.id,
    assignedBy: before?.assignedBy ?? actor.id,
    officerId: before?.officerId ?? actor.id,
    repairRound: issue.repairRound,
    instructions: job.instructions,
    defaultDeadline: defaultDeadline(priority, config, calendar).day,
  });
  await insertDeadlineEvent(connection, {
    assignmentId,
    type: "STARTED",
    deadline: job.deadline,
    createdBy: actor.id,
  });
  await insertAuditEntry(connection, {
    actor,
    action: before?.companyName ? "JOB_REASSIGNED" : "JOB_ASSIGNED",
    entityType: "ASSIGNMENT",
    entityId: assignmentId,
    issueId: issue.id,
    oldValue: before?.companyName,
    newValue: contractor.companyName,
    reason: before?.reason,
  });
  await insertNotification(connection, {
    userId: contractor.account.id,
    issueId: issue.id,
    eventType: before?.isReopened ? "JOB_REOPENED" : "JOB_ASSIGNED",
    message: before?.isReopened ? before.reason : job.instructions,
  });
}

export async function pauseDeadline(
  officer: User,
  issueId: number,
  reason: string,
): Promise<void> {
  await withTransaction(async (connection) => {
    await lockAssignable(connection, issueId);
    const job = await requireOpenAssignment(connection, issueId);
    refusePaused(job, "The deadline is already paused.");
    await saveEvent(connection, officer, job, {
      type: "PAUSED",
      pauseCause: "OFFICER",
      deadline: currentDeadline(job),
      reason,
    });
  });
}

export async function resumeDeadline(
  officer: User,
  issueId: number,
  reason: string,
  config: DeadlineConfig,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockAssignable(connection, issueId);
    const job = await requireOpenAssignment(connection, issueId);
    refuseWaitingRepair(job);
    if (!currentPause(job.events)) {
      throw new HttpError(409, "The deadline is not paused.");
    }
    const deadline = deadlineAfterResume(
      job.events,
      "OFFICER",
      new Date(),
      issue.priority!,
      await loadCalendar(connection, config),
    );
    await saveEvent(connection, officer, job, {
      type: "RESUMED",
      pauseCause: "OFFICER",
      deadline: deadline ?? noWorkingDay(),
      reason,
    });
  });
}

export async function moveDeadline(
  actor: User,
  issueId: number,
  deadline: Day,
  reason: string,
  config: DeadlineConfig,
  adminCheck?: AdminCheck,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockAssignable(connection, issueId);
    const job = await requireOpenAssignment(connection, issueId);
    adminCheck?.(issue, job, await loadCalendar(connection, config));
    refusePaused(job, "The deadline is paused. Resume it first.");
    refusePast(deadline);
    const before = currentDeadline(job);
    if (deadline === before) {
      throw new HttpError(409, "This is already the deadline.");
    }
    await saveEvent(connection, actor, job, {
      type: deadline > before ? "EXTENDED" : "SHORTENED",
      deadline,
      reason,
    });
    if (adminCheck) {
      await insertNotification(connection, {
        userId: job.officerId,
        issueId,
        eventType: "ADMIN_MOVED_DEADLINE",
        message: reason,
      });
    }
  });
}

const EVENT_RECORDS: Record<
  Exclude<DeadlineEventType, "STARTED">,
  { action: AuditAction; notification: NotificationEvent }
> = {
  PAUSED: { action: "DEADLINE_PAUSED", notification: "DEADLINE_PAUSED" },
  RESUMED: { action: "DEADLINE_RESUMED", notification: "DEADLINE_RESUMED" },
  EXTENDED: { action: "DEADLINE_EXTENDED", notification: "DEADLINE_CHANGED" },
  SHORTENED: { action: "DEADLINE_SHORTENED", notification: "DEADLINE_CHANGED" },
};

async function saveEvent(
  connection: Connection,
  officer: User,
  job: Assignment,
  event: {
    type: keyof typeof EVENT_RECORDS;
    deadline: Day;
    reason: string;
    pauseCause?: PauseCause;
  },
): Promise<void> {
  const { action, notification } = EVENT_RECORDS[event.type];
  await insertDeadlineEvent(connection, {
    assignmentId: job.id,
    createdBy: officer.id,
    ...event,
  });
  await insertAuditEntry(connection, {
    actor: officer,
    action,
    entityType: "ASSIGNMENT",
    entityId: job.id,
    issueId: job.issueId,
    oldValue: currentDeadline(job),
    newValue: event.deadline,
    reason: event.reason,
  });
  if (event.type !== "PAUSED") {
    await clearEscalationIfMoved(connection, job, event.deadline);
  }
  await insertNotification(connection, {
    userId: job.contractor.userId,
    issueId: job.issueId,
    eventType: notification,
    message: event.reason,
  });
}

export function currentDeadline(job: Assignment): Day {
  return job.events.at(-1)!.deadline;
}

export function isAssignable({ status, closure }: Issue): boolean {
  return !closure && (status === "ACKNOWLEDGED" || status === "IN_PROGRESS");
}

async function lockAssignable(
  connection: Connection,
  issueId: number,
): Promise<Issue> {
  const issue = await lockIssue(connection, issueId);
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  if (!isAssignable(issue)) {
    throw new HttpError(
      409,
      issue.closure
        ? "This issue is closed."
        : `An issue that is ${issue.status} cannot be assigned.`,
    );
  }
  return issue;
}

async function requireOpenAssignment(
  connection: Connection,
  issueId: number,
): Promise<Assignment> {
  const assignment = await findOpenAssignment(connection, issueId);
  if (!assignment) {
    throw new HttpError(409, "This issue is not assigned.");
  }
  return assignment;
}

function refusePaused(job: Assignment, message: string): void {
  if (currentPause(job.events)) {
    throw new HttpError(409, message);
  }
}

function refuseWaitingRepair(job: Assignment): void {
  if (currentPause(job.events)?.causes.includes("SUBMISSION")) {
    throw new HttpError(409, "A submitted repair is waiting for a decision.");
  }
}

function refusePast(deadline: Day): void {
  if (deadline < dayInCity(new Date())) {
    throw new HttpError(400, "The deadline must not be in the past.");
  }
}

export function noWorkingDay(): never {
  throw new HttpError(
    409,
    "The calendar has no working day for this deadline. Ask an Admin to check it.",
  );
}
