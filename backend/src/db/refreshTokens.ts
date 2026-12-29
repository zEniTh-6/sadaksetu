import type { Connection } from "oracledb";
import { query, withTransaction } from "./pool";

export async function insertRefreshToken(
  connection: Connection,
  userId: number,
  tokenHash: string,
  days: number,
): Promise<void> {
  await connection.execute(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, created_at)
     VALUES (:user_id, :token_hash,
             (SYSTIMESTAMP + NUMTODSINTERVAL(:days, 'DAY')) AT TIME ZONE 'UTC',
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    { user_id: userId, token_hash: tokenHash, days },
  );
}

export async function findRefreshTokenUser(
  tokenHash: string,
): Promise<number | undefined> {
  const [row] = await query<{ USER_ID: number }>(
    `SELECT user_id FROM refresh_tokens
     WHERE token_hash = :token_hash
       AND revoked_at IS NULL
       AND expires_at > SYSTIMESTAMP`,
    { token_hash: tokenHash },
  );
  return row?.USER_ID;
}

export async function revokeRefreshToken(tokenHash: string): Promise<void> {
  await withTransaction((connection) =>
    connection.execute(
      `UPDATE refresh_tokens SET revoked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
       WHERE token_hash = :token_hash AND revoked_at IS NULL`,
      { token_hash: tokenHash },
    ),
  );
}

export async function revokeUserRefreshTokens(
  connection: Connection,
  userId: number,
): Promise<void> {
  await connection.execute(
    `UPDATE refresh_tokens SET revoked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE user_id = :user_id AND revoked_at IS NULL`,
    { user_id: userId },
  );
}
