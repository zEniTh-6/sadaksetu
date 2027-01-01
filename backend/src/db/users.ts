import oracledb, { type Connection } from "oracledb";
import { query, queryOn } from "./pool";

export const ROLES = ["CITIZEN", "CONTRACTOR", "OFFICER", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

export interface User {
  id: number;
  role: Role;
  fullName: string;
  phone: string;
  contractorId: number | null;
  isActive: boolean;
}

export interface NewUser {
  role: Role;
  fullName: string;
  phone: string;
  passwordHash: string;
  contractorId?: number;
  createdBy?: number;
  privacyNoticeVersion?: string;
}

interface UserRow {
  ID: number;
  ROLE: Role;
  FULL_NAME: string;
  PHONE: string;
  PASSWORD_HASH: string;
  CONTRACTOR_ID: number | null;
  IS_ACTIVE: number;
  TOKENS_VALID_FROM: Date | null;
}

const COLUMNS =
  "id, role, full_name, phone, password_hash, contractor_id, is_active, tokens_valid_from";

function toUser(row: UserRow): User {
  return {
    id: row.ID,
    role: row.ROLE,
    fullName: row.FULL_NAME,
    phone: row.PHONE,
    contractorId: row.CONTRACTOR_ID,
    isActive: row.IS_ACTIVE === 1,
  };
}

export async function findUserById(id: number): Promise<User | undefined> {
  const [row] = await query<UserRow>(
    `SELECT ${COLUMNS} FROM users WHERE id = :id`,
    { id },
  );
  return row && toUser(row);
}

// With the time up to which access tokens are refused.
export interface Account {
  user: User;
  tokensValidFrom: Date | null;
}

function toAccount(row: UserRow): Account {
  return { user: toUser(row), tokensValidFrom: row.TOKENS_VALID_FROM };
}

export async function findAccount(id: number): Promise<Account | undefined> {
  const [row] = await query<UserRow>(
    `SELECT ${COLUMNS} FROM users WHERE id = :id`,
    { id },
  );
  return row && toAccount(row);
}

export async function lockAccount(
  connection: Connection,
  id: number,
): Promise<Account | undefined> {
  const [row] = await queryOn<UserRow>(
    connection,
    `SELECT ${COLUMNS} FROM users WHERE id = :id FOR UPDATE`,
    { id },
  );
  return row && toAccount(row);
}

export async function findLoginByPhone(
  phone: string,
): Promise<{ user: User; passwordHash: string } | undefined> {
  const [row] = await query<UserRow>(
    `SELECT ${COLUMNS} FROM users WHERE phone = :phone`,
    { phone },
  );
  return row && { user: toUser(row), passwordHash: row.PASSWORD_HASH };
}

export async function lockUser(
  connection: Connection,
  id: number,
): Promise<User | undefined> {
  return (await lockAccount(connection, id))?.user;
}

// The person with this id and every active Admin. All of them are locked, so
// that two Admins cannot deactivate each other at the same time.
export async function lockUserAndAdmins(
  connection: Connection,
  id: number,
): Promise<User[]> {
  const rows = await queryOn<UserRow>(
    connection,
    `SELECT ${COLUMNS} FROM users
     WHERE id = :id OR (role = 'ADMIN' AND is_active = 1)
     ORDER BY id FOR UPDATE`,
    { id },
  );
  return rows.map(toUser);
}

export async function updatePassword(
  connection: Connection,
  userId: number,
  passwordHash: string,
): Promise<void> {
  await connection.execute(
    "UPDATE users SET password_hash = :password_hash WHERE id = :id",
    { id: userId, password_hash: passwordHash },
  );
}

export async function insertUser(
  connection: Connection,
  user: NewUser,
): Promise<User> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO users (role, full_name, phone, password_hash, contractor_id,
                        is_active, created_by, privacy_notice_version,
                        privacy_accepted_at, created_at)
     VALUES (:role, :full_name, :phone, :password_hash, :contractor_id,
             1, :created_by, :privacy_notice_version,
             CASE WHEN :privacy_notice_version IS NOT NULL
             THEN SYSTIMESTAMP AT TIME ZONE 'UTC' END,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      role: user.role,
      full_name: user.fullName,
      phone: user.phone,
      password_hash: user.passwordHash,
      contractor_id: { val: user.contractorId ?? null, type: oracledb.NUMBER },
      privacy_notice_version: user.privacyNoticeVersion ?? null,
      created_by: { val: user.createdBy ?? null, type: oracledb.NUMBER },
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return {
    id: result.outBinds!.id[0],
    role: user.role,
    fullName: user.fullName,
    phone: user.phone,
    contractorId: user.contractorId ?? null,
    isActive: true,
  };
}

export async function updateUser(
  connection: Connection,
  user: User,
): Promise<void> {
  await connection.execute(
    "UPDATE users SET role = :role, is_active = :is_active WHERE id = :id",
    { id: user.id, role: user.role, is_active: user.isActive ? 1 : 0 },
  );
}

export function isPhoneTaken(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith("ORA-00001") &&
    error.message.includes("USERS_PHONE_UK")
  );
}

export function findActiveAdmins(connection: Connection): Promise<number[]> {
  return findActiveUsers(connection, "ADMIN");
}

export function findActiveOfficers(connection: Connection): Promise<number[]> {
  return findActiveUsers(connection, "OFFICER");
}

async function findActiveUsers(
  connection: Connection,
  role: Role,
): Promise<number[]> {
  const rows = await queryOn<{ ID: number }>(
    connection,
    "SELECT id FROM users WHERE role = :role AND is_active = 1 ORDER BY id",
    { role },
  );
  return rows.map((row) => row.ID);
}

export async function findStaff(
  connection: Connection,
): Promise<Map<number, User>> {
  const rows = await queryOn<UserRow>(
    connection,
    `SELECT ${COLUMNS} FROM users WHERE role IN ('OFFICER', 'ADMIN')
     ORDER BY full_name, id`,
    {},
  );
  return new Map(rows.map((row) => [row.ID, toUser(row)]));
}
