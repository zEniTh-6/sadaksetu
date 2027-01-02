import type { Connection } from "oracledb";
import { findReinspectors } from "../admin/disputes";
import type { Config } from "../config";
import {
  findAllOpenAssignments,
  findOpenAssignment,
  type Assignment,
} from "../db/assignments";
import { findOpenDisputes } from "../db/disputes";
import { findLastSubmission } from "../db/evidence";
import { findEscalations } from "../db/issueFlags";
import { lockIssue } from "../db/issues";
import {
  findLastNotification,
  findLastNotificationOf,
  insertNotification,
  insertReminder,
  type LateCounts,
} from "../db/notifications";
import { findOpenChecks } from "../db/siteChecks";
import { findSubmissionVisits } from "../db/siteInspections";
import { findActiveAdmins, findActiveOfficers, lockUser } from "../db/users";
import { isOverdueNow, isStartedLate } from "../domain/deadlineClock";
import { readDisputeWaiting } from "../domain/disputes";
import { isReminderDue, isWaitTooLong } from "../domain/lateWork";
import { readWaiting, type Waiting } from "../domain/repairDecision";
import type { WorkCalendar } from "../domain/workingDays";
import { raiseJobFlag, startedLateReason } from "../issues/systemFlags";
import { currentDeadline, loadCalendar } from "../officer/assignments";
import { mayVerify } from "../officer/verification";
import { findWaitingRepairs } from "../officer/verificationViews";
import type { JobHandlers } from "./runJobs";

type Settings = Pick<
  Config,
  "alerts" | "deadlines" | "priority" | "verification"
>;

const WAITING_ALERTS = {
  VISIT: "VISIT_LATE",
  DECISION: "DECISION_LATE",
} as const;

// These alert staff only. They never change the status, the assignment or
// anything about the contractor.
export function lateWorkAlerts(
  settings: Settings,
  getTime = () => new Date(),
): JobHandlers {
  return {
    CHECK_DEADLINES: async (connection) => {
      const now = getTime();
      const overdue = await alertOverdueJobs(connection, now);
      const waiting = await alertLongWaits(connection, settings, now);
      return `${overdue} jobs escalated, ${waiting} alerts about waiting repairs`;
    },
    // Apart from the check, because it locks users and the check locks issues.
    SEND_REMINDERS: async (connection) => {
      const sent = await sendReminders(connection, settings, getTime());
      return `${sent} reminders`;
    },
  };
}

async function alertOverdueJobs(
  connection: Connection,
  now: Date,
): Promise<number> {
  const jobs = (await findAllOpenAssignments(connection)).filter((job) =>
    isOverdueNow(job.events, now),
  );
  // Always in the same order, so that two workers cannot block each other.
  jobs.sort((a, b) => a.issueId - b.issueId);
  let escalated = 0;
  for (const { id, issueId } of jobs) {
    const issue = await lockIssue(connection, issueId);
    const job = await findOpenAssignment(connection, issueId);
    const isEscalated = (await findEscalations(connection)).has(id);
    if (
      job?.id !== id ||
      issue?.status === "RESOLVED" ||
      isEscalated ||
      !isOverdueNow(job.events, now)
    ) {
      continue;
    }
    await escalate(connection, job);
    escalated++;
  }
  return escalated;
}

async function escalate(
  connection: Connection,
  job: Assignment,
): Promise<void> {
  const deadline = currentDeadline(job);
  const late = isStartedLate(job.startedAt, job.events);
  const reason = late
    ? startedLateReason(deadline)
    : `The deadline ${deadline} has passed`;
  await raiseJobFlag(connection, job.issueId, "ESCALATED", reason, {
    assignmentId: job.id,
  });
  const message = job.startedAt
    ? `${reason}.`
    : `${reason}. Work has not started.`;
  const officers = await findActiveOfficers(connection);
  const hasOfficer = officers.includes(job.officerId);
  if (hasOfficer) {
    await insertNotification(connection, {
      userId: job.officerId,
      issueId: job.issueId,
      eventType: "DEADLINE_MISSED",
      message,
    });
  }
  for (const userId of await findActiveAdmins(connection)) {
    await insertNotification(connection, {
      userId,
      issueId: job.issueId,
      eventType: "DEADLINE_MISSED",
      message: hasOfficer
        ? message
        : `${message} The responsible Officer is no longer active, so the job needs a new one.`,
    });
  }
}

// The deadline is paused while a repair waits, so this is about SMKC and never
// about the contractor.
async function alertLongWaits(
  connection: Connection,
  settings: Settings,
  now: Date,
): Promise<number> {
  const calendar = await loadCalendar(connection, settings.deadlines);
  const late = (await findWaitingRepairs(connection, settings)).filter(
    ({ view }) => isLongWait(view, settings, now, calendar),
  );
  late.sort((a, b) => a.view.id - b.view.id);
  let alerts = 0;
  for (const { job, view } of late) {
    await lockIssue(connection, view.id);
    const submission = (await findLastSubmission(connection, view.id))!;
    if (submission.state !== "SUBMITTED") {
      continue;
    }
    const waiting = readWaiting(
      submission.sentAt,
      await findSubmissionVisits(connection, submission.id),
    );
    if (
      !isLongWait(waiting, settings, now, calendar) ||
      (await findFirstAlert(connection, view.id, waiting))
    ) {
      continue;
    }
    for (const userId of await findResponsible(
      connection,
      waiting,
      job,
      settings,
    )) {
      await insertNotification(connection, {
        userId,
        issueId: view.id,
        eventType: WAITING_ALERTS[waiting.waitingFor],
      });
    }
    alerts++;
  }
  return alerts;
}

function isLongWait(
  { waitingFor, waitingSince }: Waiting,
  { alerts }: Settings,
  now: Date,
  calendar: WorkCalendar,
): boolean {
  const limit =
    waitingFor === "VISIT" ? alerts.visitLimitDays : alerts.decisionLimitDays;
  return isWaitTooLong(waitingSince, now, limit, calendar);
}

// Undefined if nobody was told about this wait yet. An alert from before the
// wait started was about an earlier one.
async function findFirstAlert(
  connection: Connection,
  issueId: number,
  { waitingFor, waitingSince }: Waiting,
): Promise<Date | undefined> {
  const last = await findLastNotification(
    connection,
    issueId,
    WAITING_ALERTS[waitingFor],
  );
  return last && last > waitingSince ? last : undefined;
}

async function findResponsible(
  connection: Connection,
  { waitingFor }: Waiting,
  job: Assignment,
  settings: Settings,
): Promise<number[]> {
  if (waitingFor === "DECISION") {
    return findActiveAdmins(connection);
  }
  return (await findActiveOfficers(connection)).filter((id) =>
    mayVerify(id, job, settings),
  );
}

interface LateItem {
  kind: keyof LateCounts;
  // Null if there is no message before the reminder.
  alertedAt: Date | null;
  userIds: number[];
}

async function sendReminders(
  connection: Connection,
  settings: Settings,
  now: Date,
): Promise<number> {
  const calendar = await loadCalendar(connection, settings.deadlines);
  const items = [
    ...(await findOverdueItems(connection, now)),
    ...(await findWaitingItems(connection, settings, now, calendar)),
    ...(await findDisputeItems(connection, settings, now, calendar)),
    ...(await findSiteCheckItems(connection, settings, now, calendar)),
  ];
  const userIds = [...new Set(items.flatMap((item) => item.userIds))];
  userIds.sort((a, b) => a - b);
  let sent = 0;
  for (const userId of userIds) {
    const own = items.filter((item) => item.userIds.includes(userId));
    // Locked, so that two workers cannot both send it.
    await lockUser(connection, userId);
    const isDue = isReminderDue(
      own.map(({ alertedAt }) => alertedAt),
      await findLastNotificationOf(connection, userId, "REMINDER"),
      now,
      settings.alerts.reminderRepeatDays,
      calendar,
    );
    if (isDue) {
      const count = (kind: LateItem["kind"]) =>
        own.filter((item) => item.kind === kind).length;
      await insertReminder(connection, userId, {
        overdue: count("overdue"),
        visits: count("visits"),
        decisions: count("decisions"),
        disputes: count("disputes"),
        reinspections: count("reinspections"),
        siteChecks: count("siteChecks"),
      });
      sent++;
    }
  }
  return sent;
}

async function findOverdueItems(
  connection: Connection,
  now: Date,
): Promise<LateItem[]> {
  const admins = await findActiveAdmins(connection);
  const officers = await findActiveOfficers(connection);
  const escalations = await findEscalations(connection);
  return (await findAllOpenAssignments(connection))
    .filter((job) => escalations.has(job.id) && isOverdueNow(job.events, now))
    .map((job) => ({
      kind: "overdue",
      alertedAt: escalations.get(job.id)!,
      userIds: [
        ...admins,
        ...officers.filter((officerId) => officerId === job.officerId),
      ],
    }));
}

async function findWaitingItems(
  connection: Connection,
  settings: Settings,
  now: Date,
  calendar: WorkCalendar,
): Promise<LateItem[]> {
  const items: LateItem[] = [];
  for (const { job, view } of await findWaitingRepairs(connection, settings)) {
    const alertedAt = await findFirstAlert(connection, view.id, view);
    if (alertedAt && isLongWait(view, settings, now, calendar)) {
      items.push({
        kind: view.waitingFor === "VISIT" ? "visits" : "decisions",
        alertedAt,
        userIds: await findResponsible(connection, view, job, settings),
      });
    }
  }
  return items;
}

async function findDisputeItems(
  connection: Connection,
  settings: Settings,
  now: Date,
  calendar: WorkCalendar,
): Promise<LateItem[]> {
  const { disputeLimitDays, reinspectionLimitDays } = settings.alerts;
  const items: LateItem[] = [];
  for (const dispute of await findOpenDisputes(connection)) {
    const { waitingFor, waitingSince } = readDisputeWaiting(
      dispute.openedAt,
      dispute.reinspections,
    );
    const isVisit = waitingFor === "VISIT";
    const limit = isVisit ? reinspectionLimitDays : disputeLimitDays;
    if (isWaitTooLong(waitingSince, now, limit, calendar)) {
      items.push({
        kind: isVisit ? "reinspections" : "disputes",
        alertedAt: null,
        userIds: isVisit
          ? await findReinspectors(connection, dispute, settings)
          : await findActiveAdmins(connection),
      });
    }
  }
  return items;
}

// Only the reminder tells about these, so there is no message before it.
async function findSiteCheckItems(
  connection: Connection,
  { alerts }: Settings,
  now: Date,
  calendar: WorkCalendar,
): Promise<LateItem[]> {
  const userIds = await findActiveOfficers(connection);
  return (await findOpenChecks(connection))
    .filter(({ requestedAt }) =>
      isWaitTooLong(requestedAt, now, alerts.siteCheckLimitDays, calendar),
    )
    .map(() => ({ kind: "siteChecks", alertedAt: null, userIds }));
}
