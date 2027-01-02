import type { Connection } from "oracledb";
import { queryOn } from "./pool";

type EntityType =
  | "ISSUE"
  | "REPORT_PHOTO"
  | "INFO_REQUEST"
  | "ADDED_DETAIL"
  | "PROGRESS_UPDATE"
  | "REPAIR_SUBMISSION"
  | "SITE_PHOTO"
  | "FINDING"
  | "FEEDBACK_ANSWER";

export async function findEntityByRequestId(
  connection: Connection,
  userId: number,
  clientRequestId: string,
  entityType: EntityType,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ENTITY_ID: number }>(
    connection,
    `SELECT entity_id FROM idempotency_keys
     WHERE user_id = :user_id
       AND client_request_id = :client_request_id
       AND entity_type = :entity_type`,
    {
      user_id: userId,
      client_request_id: clientRequestId,
      entity_type: entityType,
    },
  );
  return row?.ENTITY_ID;
}

export async function isRequestIdUsed(
  connection: Connection,
  userId: number,
  clientRequestId: string,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM idempotency_keys
     WHERE user_id = :user_id AND client_request_id = :client_request_id`,
    { user_id: userId, client_request_id: clientRequestId },
  );
  return rows.length > 0;
}

export async function insertRequestId(
  connection: Connection,
  userId: number,
  clientRequestId: string,
  entityType: EntityType,
  entityId: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO idempotency_keys (user_id, client_request_id, entity_type,
                                   entity_id, created_at)
     VALUES (:user_id, :client_request_id, :entity_type,
             :entity_id, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      user_id: userId,
      client_request_id: clientRequestId,
      entity_type: entityType,
      entity_id: entityId,
    },
  );
}
