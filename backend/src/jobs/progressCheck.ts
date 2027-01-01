import type { Connection } from "oracledb";
import type { DeadlineConfig } from "../config";
import { findStartedJobsAt, type Assignment } from "../db/assignments";
import { hasEvidenceOn } from "../db/evidence";
import { hasMissedProgressFlag } from "../db/issueFlags";
import { lockIssue } from "../db/issues";
import { findLastDay, insertScheduledJob, isJobKnown } from "../db/jobs";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import { needsPhotoOn } from "../domain/dailyProgress";
import {
  dayInCity,
  nextDay,
  previousDay,
  timeInCity,
  type Day,
  type WorkCalendar,
} from "../domain/workingDays";
import { raiseJobFlag } from "../issues/systemFlags";
import { loadCalendar } from "../officer/assignments";
import type { JobHandlers } from "./runJobs";

const JOB_TYPE = "CHECK_PROGRESS";

// Adds a check for every evening since the last one, so that no day is missed
// when the worker was not running.
export async function scheduleProgressChecks(
  now: Date,
  hour: number,
  maxAttempts: number,
): Promise<void> {
  const today = dayInCity(now);
  const lastDue = now >= timeInCity(today, hour) ? today : previousDay(today);
  try {
    await withTransaction(async (connection) => {
      const checked = await findLastDay(connection, JOB_TYPE);
      let day = checked === null ? lastDue : nextDay(toDay(checked));
      for (; day <= lastDue; day = nextDay(day)) {
        await insertScheduledJob(
          connection,
          JOB_TYPE,
          toNumber(day),
          maxAttempts,
        );
      }
    });
  } catch (error) {
    if (!isJobKnown(error)) {
      throw error;
    }
  }
}

function toNumber(day: Day): number {
  return Number(day.replaceAll("-", ""));
}

function toDay(value: number): Day {
  return String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
}

export function progressChecks(
  hour: number,
  config: DeadlineConfig,
): JobHandlers {
  return {
    CHECK_PROGRESS: async (connection, dayNumber) => {
      const day = toDay(dayNumber);
      const checkedAt = timeInCity(day, hour);
      const calendar = await loadCalendar(connection, config);
      const jobs = await findStartedJobsAt(connection, checkedAt);
      // Always in the same order, so that two workers cannot block each other.
      jobs.sort((a, b) => a.issueId - b.issueId);
      let missed = 0;
      for (const job of jobs) {
        if (await alertIfMissed(connection, job, day, checkedAt, calendar)) {
          missed++;
        }
      }
      return `${missed} of ${jobs.length} jobs without a photo on ${day}`;
    },
  };
}

async function alertIfMissed(
  connection: Connection,
  job: Assignment,
  day: Day,
  checkedAt: Date,
  calendar: WorkCalendar,
): Promise<boolean> {
  // Locked, so that a photo arriving now is either seen here or closes the
  // alert.
  const issue = (await lockIssue(connection, job.issueId))!;
  const started = { startedAt: job.startedAt!, events: job.events };
  if (
    !needsPhotoOn(day, checkedAt, started, issue.priority!, calendar) ||
    (await hasEvidenceOn(connection, job.id, day)) ||
    (await hasMissedProgressFlag(connection, job.id, day))
  ) {
    return false;
  }
  const reason = `No progress photo from ${job.contractor.companyName} on ${day}`;
  await raiseJobFlag(connection, issue.id, "MISSED_PROGRESS", reason, {
    assignmentId: job.id,
    workDate: day,
  });
  await insertNotification(connection, {
    userId: job.assignedBy,
    issueId: issue.id,
    eventType: "MISSED_PROGRESS",
    message: reason,
  });
  return true;
}
