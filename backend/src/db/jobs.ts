import oracledb, { type Connection } from "oracledb";
import { queryOn } from "./pool";

export type JobType =
  | "LOCATION_CHECK"
  | "PHOTO_HASH_CHECK"
  | "AI_CHECK"
  | "FIND_RELATED"
  | "CHECK_PROGRESS"
  | "CHECK_DEADLINES"
  | "SEND_REMINDERS"
  | "CLOSE_FEEDBACK"
  | "COMPARE_TEXTS"
  | "DAMAGE_CHECK"
  | "WRITE_OUT"
  | "DELETE_RECORDINGS";

export type JobState = "QUEUED" | "RUNNING" | "DONE" | "FAILED";

// The jobs that call the AI service.
export const AI_JOBS = [
  "AI_CHECK",
  "COMPARE_TEXTS",
  "DAMAGE_CHECK",
  "WRITE_OUT",
] as const;

export interface Job {
  id: number;
  type: JobType;
  entityId: number;
  attempt: number;
  maxAttempts: number;
}

export async function insertJob(
  connection: Connection,
  type: JobType,
  entityId: number,
  maxAttempts: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO jobs (job_type, entity_id, state, attempts, max_attempts,
                       run_at, created_at)
     VALUES (:job_type, :entity_id, 'QUEUED', 0, :max_attempts,
             SYSTIMESTAMP AT TIME ZONE 'UTC', SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    { job_type: type, entity_id: entityId, max_attempts: maxAttempts },
  );
}

// The entity id of a scheduled job is its time as a number. For a daily job that
// is the day, such as 20270104.
export async function insertScheduledJob(
  connection: Connection,
  type: JobType,
  time: number,
  maxAttempts: number,
): Promise<void> {
  // The dedupe key is unique, so a second worker cannot add the same job.
  await connection.execute(
    `INSERT INTO jobs (job_type, entity_id, dedupe_key, state, attempts,
                       max_attempts, run_at, created_at)
     VALUES (:job_type, :time, :job_type || ':' || :time, 'QUEUED', 0,
             :max_attempts, SYSTIMESTAMP AT TIME ZONE 'UTC',
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    { job_type: type, time, max_attempts: maxAttempts },
  );
}

export function isJobKnown(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith("ORA-00001") &&
    error.message.includes("JOBS_DEDUPE_UK")
  );
}

export async function findLastDay(
  connection: Connection,
  type: JobType,
): Promise<number | null> {
  const [row] = await queryOn<{ LAST_DAY: number | null }>(
    connection,
    "SELECT MAX(entity_id) AS last_day FROM jobs WHERE job_type = :job_type",
    { job_type: type },
  );
  return row.LAST_DAY;
}

// Takes the next due job of these types and marks it RUNNING. A RUNNING job
// whose time is up belonged to a worker that crashed.
export async function claimJob(
  connection: Connection,
  types: JobType[],
): Promise<Job | undefined> {
  const names = types.map((_type, index) => `:type${index}`).join(", ");
  const row = await lockFirstRow<{
    ID: number;
    JOB_TYPE: JobType;
    ENTITY_ID: number;
    ATTEMPTS: number;
    MAX_ATTEMPTS: number;
  }>(
    connection,
    `SELECT id, job_type, entity_id, attempts, max_attempts FROM jobs
     WHERE job_type IN (${names})
       AND ((state = 'QUEUED' AND run_at <= SYSTIMESTAMP)
         OR (state = 'RUNNING' AND locked_until < SYSTIMESTAMP
             AND attempts < max_attempts))
     ORDER BY run_at, id
     FOR UPDATE SKIP LOCKED`,
    Object.fromEntries(types.map((type, index) => [`type${index}`, type])),
  );
  if (!row) {
    return undefined;
  }

  // The attempts are compared again, in case another worker took the job after
  // the query started.
  const result = await connection.execute(
    `UPDATE jobs
     SET state = 'RUNNING', attempts = attempts + 1,
         locked_until = SYSTIMESTAMP AT TIME ZONE 'UTC' + INTERVAL '5' MINUTE
     WHERE id = :id AND attempts = :attempts
       AND state IN ('QUEUED', 'RUNNING')`,
    { id: row.ID, attempts: row.ATTEMPTS },
  );
  if (result.rowsAffected !== 1) {
    return undefined;
  }
  return {
    id: row.ID,
    type: row.JOB_TYPE,
    entityId: row.ENTITY_ID,
    attempt: row.ATTEMPTS + 1,
    maxAttempts: row.MAX_ATTEMPTS,
  };
}

// SKIP LOCKED locks rows as they are fetched, and does not work with FETCH
// FIRST. Fetching a single row leaves the other jobs to the other workers.
async function lockFirstRow<Row>(
  connection: Connection,
  sql: string,
  binds: Record<string, string>,
): Promise<Row | undefined> {
  const { resultSet } = await connection.execute<Row>(sql, binds, {
    outFormat: oracledb.OUT_FORMAT_OBJECT,
    resultSet: true,
    prefetchRows: 0,
    fetchArraySize: 1,
  });
  try {
    return await resultSet!.getRow();
  } finally {
    await resultSet!.close();
  }
}

// The attempt number shows whether the job is still ours. It is not when it
// took so long that another worker started it again.
const STILL_OURS = "id = :id AND state = 'RUNNING' AND attempts = :attempt";

export async function finishJob(
  connection: Connection,
  job: Job,
): Promise<boolean> {
  const result = await connection.execute(
    `UPDATE jobs
     SET state = 'DONE', locked_until = NULL, last_error = NULL,
         finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE ${STILL_OURS}`,
    { id: job.id, attempt: job.attempt },
  );
  return result.rowsAffected === 1;
}

export async function retryJob(
  connection: Connection,
  job: Job,
  error: string,
  delayMinutes: number,
): Promise<void> {
  await connection.execute(
    `UPDATE jobs
     SET state = 'QUEUED', locked_until = NULL, last_error = :error,
         run_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
                  + NUMTODSINTERVAL(:delay_minutes, 'MINUTE')
     WHERE ${STILL_OURS}`,
    {
      id: job.id,
      attempt: job.attempt,
      error,
      delay_minutes: delayMinutes,
    },
  );
}

export async function failJob(
  connection: Connection,
  job: Job,
  error: string,
): Promise<void> {
  await connection.execute(
    `UPDATE jobs
     SET state = 'FAILED', locked_until = NULL, last_error = :error,
         finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE ${STILL_OURS}`,
    { id: job.id, attempt: job.attempt, error },
  );
}

// Jobs whose worker crashed during the last attempt.
export async function failAbandonedJobs(
  connection: Connection,
): Promise<number> {
  const result = await connection.execute(
    `UPDATE jobs
     SET state = 'FAILED', locked_until = NULL, last_error = 'WORKER_STOPPED',
         finished_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE state = 'RUNNING' AND locked_until < SYSTIMESTAMP
       AND attempts >= max_attempts`,
  );
  return result.rowsAffected ?? 0;
}
