import oracledb, { type Connection } from "oracledb";

export async function insertSupport(
  connection: Connection,
  issueId: number,
  userId: number,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issue_supports (issue_id, user_id, created_at)
     VALUES (:issue_id, :user_id, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      issue_id: issueId,
      user_id: userId,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export function isAlreadySupported(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith("ORA-00001") &&
    error.message.includes("ISSUE_SUPPORTS_UK")
  );
}
