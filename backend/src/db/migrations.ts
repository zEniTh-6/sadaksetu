import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Connection } from "oracledb";
import { withConnection } from "./pool";

const FILE_NAME = /^(\d{4})_[a-z0-9_]+\.sql$/;

export async function runMigrations(directory: string): Promise<string[]> {
  const files = await listMigrationFiles(directory);

  return withConnection(async (connection) => {
    await checkCharacterSet(connection);
    await createMigrationsTable(connection);
    const applied = await findAppliedFiles(connection);
    const pending = files.filter((file) => !applied.has(file));

    for (const file of pending) {
      await applyFile(connection, directory, file);
    }
    return pending;
  });
}

async function listMigrationFiles(directory: string): Promise<string[]> {
  const names = await readdir(directory);
  const files = names.filter((name) => name.endsWith(".sql")).sort();

  const numbers = new Set<string>();
  for (const file of files) {
    const number = FILE_NAME.exec(file)?.[1];
    if (!number) {
      throw new Error(`${file} must be named like 0001_create_users.sql`);
    }
    if (numbers.has(number)) {
      throw new Error(`More than one migration has the number ${number}`);
    }
    numbers.add(number);
  }
  return files;
}

export function splitStatements(sql: string): string[] {
  return sql
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(/;[ \t]*(?:\n|$)/)
    .map((statement) => statement.trim())
    .filter((statement) => statement !== "");
}

// Any other character set loses Marathi text without an error. Oracle 12c on
// Windows does not use this one unless it was chosen during the installation.
export async function checkCharacterSet(connection: Connection): Promise<void> {
  const result = await connection.execute<[string]>(
    `SELECT value FROM nls_database_parameters
     WHERE parameter = 'NLS_CHARACTERSET'`,
  );
  const characterSet = result.rows?.[0]?.[0];
  if (characterSet !== "AL32UTF8") {
    throw new Error(
      `The database uses the character set ${characterSet}, but Marathi text needs AL32UTF8. Nothing was changed.`,
    );
  }
}

async function createMigrationsTable(connection: Connection): Promise<void> {
  const existing = await connection.execute(
    "SELECT table_name FROM user_tables WHERE table_name = 'SCHEMA_MIGRATIONS'",
  );
  if (existing.rows?.length) {
    return;
  }
  await connection.execute(
    `CREATE TABLE schema_migrations (
       file_name  VARCHAR2(255) CONSTRAINT schema_migrations_pk PRIMARY KEY,
       applied_at TIMESTAMP WITH TIME ZONE NOT NULL
     )`,
  );
}

async function findAppliedFiles(connection: Connection): Promise<Set<string>> {
  const result = await connection.execute<[string]>(
    "SELECT file_name FROM schema_migrations",
  );
  return new Set(result.rows?.map(([fileName]) => fileName));
}

async function applyFile(
  connection: Connection,
  directory: string,
  file: string,
): Promise<void> {
  const statements = splitStatements(
    await readFile(path.join(directory, file), "utf8"),
  );
  if (statements.length === 0) {
    throw new Error(`${file} has no SQL statements`);
  }

  for (const [index, statement] of statements.entries()) {
    try {
      await connection.execute(statement);
    } catch (error) {
      await connection.rollback();
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(
        `${file} failed at statement ${index + 1} of ${statements.length}: ${reason}`,
        { cause: error },
      );
    }
  }

  await connection.execute(
    `INSERT INTO schema_migrations (file_name, applied_at)
     VALUES (:file_name, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    { file_name: file },
  );
  await connection.commit();
}
