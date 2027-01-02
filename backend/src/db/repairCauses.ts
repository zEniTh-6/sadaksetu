import type { Connection } from "oracledb";
import type { Cause } from "../domain/trackRecord";
import { queryOn } from "./pool";

// The new report at the same place, or the dispute after a repair.
export type CauseAbout = { issueId: number } | { disputeId: number };

export interface RepairCause {
  id: number;
  cause: Cause;
  reason: string;
  recordedBy: string;
  recordedAt: Date;
}

const columnOf = (about: CauseAbout) =>
  "issueId" in about
    ? { column: "issue_id", id: about.issueId }
    : { column: "dispute_id", id: about.disputeId };

export async function findCause(
  connection: Connection,
  about: CauseAbout,
): Promise<RepairCause | null> {
  const { column, id } = columnOf(about);
  const [row] = await queryOn<{
    ID: number;
    CAUSE: Cause;
    REASON: string;
    FULL_NAME: string;
    RECORDED_AT: Date;
  }>(
    connection,
    `SELECT c.id, c.cause, c.reason, u.full_name, c.recorded_at
     FROM repair_causes c JOIN users u ON u.id = c.recorded_by
     WHERE c.${column} = :id`,
    { id },
  );
  return row
    ? {
        id: row.ID,
        cause: row.CAUSE,
        reason: row.REASON,
        recordedBy: row.FULL_NAME,
        recordedAt: row.RECORDED_AT,
      }
    : null;
}

export async function insertCause(
  connection: Connection,
  about: CauseAbout,
  { cause, reason }: { cause: Cause; reason: string },
  userId: number,
): Promise<void> {
  const { column, id } = columnOf(about);
  await connection.execute(
    `INSERT INTO repair_causes (${column}, cause, reason, recorded_by,
                                recorded_at)
     VALUES (:id, :cause, :reason, :user_id, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    { id, cause, reason, user_id: userId },
  );
}

export async function updateCause(
  connection: Connection,
  id: number,
  { cause, reason }: { cause: Cause; reason: string },
  userId: number,
): Promise<void> {
  await connection.execute(
    `UPDATE repair_causes
     SET cause = :cause, reason = :reason, recorded_by = :user_id,
         recorded_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id, cause, reason, user_id: userId },
  );
}
