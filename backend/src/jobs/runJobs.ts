import { setTimeout as sleep } from "node:timers/promises";
import type { Connection } from "oracledb";
import {
  claimJob,
  failAbandonedJobs,
  failJob,
  finishJob,
  retryJob,
  type Job,
  type JobType,
} from "../db/jobs";
import { withTransaction } from "../db/pool";

// Returns a short outcome for the log, without personal data. The changes a
// handler makes are saved together with the end of the job, or not at all.
type JobHandler = (connection: Connection, entityId: number) => Promise<string>;

export type JobHandlers = Partial<Record<JobType, JobHandler>>;

const POLL_MS = 5000;
const MAX_DELAY_MINUTES = 6 * 60;

export async function runJobs(
  handlers: JobHandlers,
  signal: AbortSignal,
  pollMs = POLL_MS,
): Promise<void> {
  while (!signal.aborted) {
    let foundJob = false;
    try {
      foundJob = await runNextJob(handlers);
    } catch (error) {
      console.error(`worker: ${describeError(error)}`);
    }
    if (!foundJob) {
      await sleep(pollMs, undefined, { signal }).catch(() => undefined);
    }
  }
}

export async function runNextJob(handlers: JobHandlers): Promise<boolean> {
  const abandoned = await withTransaction(failAbandonedJobs);
  if (abandoned > 0) {
    console.error(`worker: ${abandoned} abandoned jobs FAILED`);
  }

  const types = Object.keys(handlers) as JobType[];
  const job = await withTransaction((connection) =>
    claimJob(connection, types),
  );
  if (!job) {
    return false;
  }
  await runJob(job, handlers[job.type]!);
  return true;
}

async function runJob(job: Job, handler: JobHandler): Promise<void> {
  const name = `job ${job.id} ${job.type}, attempt ${job.attempt} of ${job.maxAttempts}`;
  try {
    const outcome = await withTransaction(async (connection) => {
      const result = await handler(connection, job.entityId);
      if (!(await finishJob(connection, job))) {
        throw new Error("Another worker has taken over this job");
      }
      return result;
    });
    console.log(`${name}: DONE, ${outcome}`);
  } catch (error) {
    const problem = describeError(error);
    if (job.attempt >= job.maxAttempts) {
      await withTransaction((connection) => failJob(connection, job, problem));
      console.error(`${name}: FAILED, ${problem}`);
      return;
    }
    const delay = retryDelayMinutes(job.attempt);
    await withTransaction((connection) =>
      retryJob(connection, job, problem, delay),
    );
    console.error(`${name}: retry in ${delay} min, ${problem}`);
  }
}

export function retryDelayMinutes(attempt: number): number {
  return Math.min(2 ** (attempt - 1), MAX_DELAY_MINUTES);
}

// The message can hold personal data, so only the code or the type of the error
// and the place in our code are kept.
function describeError(error: unknown): string {
  if (!(error instanceof Error)) {
    return "unknown error";
  }
  const code = "code" in error ? String(error.code) : error.name;
  const place = /[\\/](?:src|dist)[\\/]([\w\\/.]+:\d+)/.exec(
    error.stack?.split(error.message).pop() ?? "",
  )?.[1];
  return place ? `${code} at ${place}` : code;
}
