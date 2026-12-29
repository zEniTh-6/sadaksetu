import type { Connection } from "oracledb";

// 20 attempts cover a weekend during which the AI service is down.
const MAX_ATTEMPTS = {
  AI_CHECK_PHOTO: 20,
  FIND_RELATED: 5,
};

export async function insertJob(
  connection: Connection,
  type: keyof typeof MAX_ATTEMPTS,
  entityId: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO jobs (job_type, entity_id, state, attempts, max_attempts,
                       run_at, created_at)
     VALUES (:job_type, :entity_id, 'QUEUED', 0, :max_attempts,
             SYSTIMESTAMP AT TIME ZONE 'UTC', SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      job_type: type,
      entity_id: entityId,
      max_attempts: MAX_ATTEMPTS[type],
    },
  );
}
