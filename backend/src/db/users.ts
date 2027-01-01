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
}

const COLUMNS =
  "id, role, full_name, phone, password_hash, contractor_id, is_active";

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
  const [row] = await queryOn<UserRow>(
    connection,
    `SELECT ${COLUMNS} FROM users WHERE id = :id FOR UPDATE`,
    { id },
  );
  return row && toUser(row);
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

export async function findActiveAdmins(
  connection: Connection,
): Promise<number[]> {
  const rows = await queryOn<{ ID: number }>(
    connection,
    "SELECT id FROM users WHERE role = 'ADMIN' AND is_active = 1 ORDER BY id",
    {},
  );
  return rows.map((row) => row.ID);
}
