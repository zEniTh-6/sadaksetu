import type { Connection } from "oracledb";
import { query, timeBind, withTransaction } from "./pool";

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

export async function markSessionUsed(tokenHash: string): Promise<void> {
  await withTransaction((connection) =>
    connection.execute(
      `UPDATE refresh_tokens SET last_used_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
       WHERE token_hash = :token_hash AND revoked_at IS NULL`,
      { token_hash: tokenHash },
    ),
  );
}

export interface Session {
  id: number;
  startedAt: Date;
  lastUsedAt: Date;
  endsAt: Date;
}

export async function findSessions(userId: number): Promise<Session[]> {
  const rows = await query<{
    ID: number;
    CREATED_AT: Date;
    LAST_USED_AT: Date;
    EXPIRES_AT: Date;
  }>(
    `SELECT id, created_at, NVL(last_used_at, created_at) AS last_used_at,
            expires_at
     FROM refresh_tokens
     WHERE user_id = :user_id AND revoked_at IS NULL
       AND expires_at > SYSTIMESTAMP
     ORDER BY 3 DESC, id DESC`,
    { user_id: userId },
  );
  return rows.map((row) => ({
    id: row.ID,
    startedAt: row.CREATED_AT,
    lastUsedAt: row.LAST_USED_AT,
    endsAt: row.EXPIRES_AT,
  }));
}

// Returns false if the person has no such session. An access token from it
// still works until it expires.
export async function endSession(
  connection: Connection,
  userId: number,
  id: number,
): Promise<boolean> {
  const result = await connection.execute(
    `UPDATE refresh_tokens SET revoked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id AND user_id = :user_id AND revoked_at IS NULL
       AND expires_at > SYSTIMESTAMP`,
    { id, user_id: userId },
  );
  return result.rowsAffected === 1;
}

// Also refuses the access tokens that were already given out. Their time comes
// from the clock of the backend, so this one does too.
export async function endAllSessions(
  connection: Connection,
  userId: number,
): Promise<void> {
  await connection.execute(
    "UPDATE users SET tokens_valid_from = :now WHERE id = :id",
    { id: userId, now: timeBind(new Date()) },
  );
  await connection.execute(
    `UPDATE refresh_tokens SET revoked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE user_id = :user_id AND revoked_at IS NULL`,
    { user_id: userId },
  );
}
