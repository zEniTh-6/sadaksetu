import oracledb from "oracledb";
import type { DbConfig } from "../config";

const CONNECT_TIMEOUT_SECONDS = 5;

let pool: oracledb.Pool | undefined;

export async function openPool(db: DbConfig): Promise<void> {
  if (pool) {
    throw new Error("The database pool is already open");
  }
  pool = await oracledb.createPool({
    ...db,
    // With no minimum, the API can start while the database is still down.
    poolMin: 0,
    poolMax: 10,
    connectTimeout: CONNECT_TIMEOUT_SECONDS,
    queueTimeout: CONNECT_TIMEOUT_SECONDS * 1000,
    sessionCallback: useUtc,
  });
}

export async function closePool(): Promise<void> {
  const closing = pool;
  pool = undefined;
  await closing?.close(5);
}

function useUtc(
  connection: oracledb.Connection,
  _requestedTag: string,
  done: (error?: oracledb.DBError) => void,
): void {
  connection.execute("ALTER SESSION SET TIME_ZONE = 'UTC'").then(
    () => done(),
    (error) => done(error),
  );
}

export async function withConnection<T>(
  work: (connection: oracledb.Connection) => Promise<T>,
): Promise<T> {
  if (!pool) {
    throw new Error("The database pool is not open");
  }
  const connection = await pool.getConnection();
  try {
    return await work(connection);
  } finally {
    await connection.close();
  }
}

// For reads. Changes made here are never committed; use withTransaction.
export async function query<Row>(
  sql: string,
  binds: oracledb.BindParameters = {},
): Promise<Row[]> {
  return withConnection((connection) => queryOn<Row>(connection, sql, binds));
}

export async function queryOn<Row>(
  connection: oracledb.Connection,
  sql: string,
  binds: oracledb.BindParameters,
): Promise<Row[]> {
  const result = await connection.execute<Row>(sql, binds, {
    outFormat: oracledb.OUT_FORMAT_OBJECT,
  });
  return result.rows ?? [];
}

// One row with photos, which the driver would otherwise return as streams.
export async function readBlob<Row>(
  sql: string,
  binds: Record<string, number | null>,
): Promise<Row | undefined> {
  return withConnection(async (connection) => {
    const result = await connection.execute<Row>(sql, binds, {
      fetchTypeHandler: ({ dbType }) =>
        dbType === oracledb.DB_TYPE_BLOB
          ? { type: oracledb.BUFFER }
          : undefined,
    });
    return result.rows?.[0];
  });
}

export async function withTransaction<T>(
  work: (connection: oracledb.Connection) => Promise<T>,
): Promise<T> {
  return withConnection(async (connection) => {
    try {
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    }
  });
}

// Named binds for an IN list. Oracle allows up to 1000 of them.
export function idList(ids: number[]): {
  sql: string;
  binds: Record<string, number>;
} {
  return {
    sql: ids.map((_id, index) => `:id${index}`).join(", "),
    binds: Object.fromEntries(ids.map((id, index) => [`id${index}`, id])),
  };
}

// The driver stores a plain Date as the local time of the computer, so every
// time has to be bound with this.
export function timeBind(value: Date | undefined) {
  return { val: value ?? null, type: oracledb.DB_TYPE_TIMESTAMP_TZ };
}
