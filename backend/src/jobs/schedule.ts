import { insertScheduledJob, isJobKnown, type JobType } from "../db/jobs";
import { withTransaction } from "../db/pool";

const MINUTE_MS = 60_000;

// Adds the jobs once in every interval. An interval that was missed while the
// worker was not running is not caught up, because a later check finds the same.
export function scheduleEvery(
  minutes: number,
  types: JobType[],
  maxAttempts: number,
): (now: Date) => Promise<void> {
  let lastSlot: number | undefined;
  return async (now) => {
    const slot = Math.floor(now.getTime() / MINUTE_MS / minutes) * minutes;
    if (slot === lastSlot) {
      return;
    }
    try {
      await withTransaction(async (connection) => {
        for (const type of types) {
          await insertScheduledJob(connection, type, slot, maxAttempts);
        }
      });
    } catch (error) {
      // Another worker has added them.
      if (!isJobKnown(error)) {
        throw error;
      }
    }
    lastSlot = slot;
  };
}
