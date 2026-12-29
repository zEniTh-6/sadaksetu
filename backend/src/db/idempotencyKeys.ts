import type { Connection } from "oracledb";
import { queryOn } from "./pool";

export async function findIssueByRequestId(
  connection: Connection,
  userId: number,
  clientRequestId: string,
): Promise<number | undefined> {
  const [row] = await queryOn<{ ENTITY_ID: number }>(
    connection,
    `SELECT entity_id FROM idempotency_keys
     WHERE user_id = :user_id
       AND client_request_id = :client_request_id
       AND entity_type = 'ISSUE'`,
    { user_id: userId, client_request_id: clientRequestId },
  );
  return row?.ENTITY_ID;
}

export async function insertIssueRequestId(
  connection: Connection,
  userId: number,
  clientRequestId: string,
  issueId: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO idempotency_keys (user_id, client_request_id, entity_type,
                                   entity_id, created_at)
     VALUES (:user_id, :client_request_id, 'ISSUE',
             :entity_id, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      user_id: userId,
      client_request_id: clientRequestId,
      entity_id: issueId,
    },
  );
}
