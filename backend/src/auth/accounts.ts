import type { Connection } from "oracledb";
import { insertAuditEntry } from "../db/auditLog";
import { insertContractor } from "../db/contractors";
import { withTransaction } from "../db/pool";
import { endAllSessions } from "../db/refreshTokens";
import {
  insertUser,
  isPhoneTaken,
  lockUser,
  updatePassword,
  type Role,
  type User,
} from "../db/users";
import { HttpError } from "../errors";
import { createTemporaryPassword, hashPassword } from "./passwords";

export interface AccountDetails {
  role: Role;
  fullName: string;
  phone: string;
  password: string;
  companyName?: string;
  contactPhone?: string;
  privacyNoticeVersion?: string;
}

// Without createdBy, a citizen created their own account.
export async function createAccount(
  details: AccountDetails,
  createdBy?: User | "SYSTEM",
): Promise<User> {
  const passwordHash = await hashPassword(details.password);
  const creator = createdBy === "SYSTEM" ? undefined : createdBy;

  try {
    return await withTransaction(async (connection) => {
      const user = await insertUser(connection, {
        role: details.role,
        fullName: details.fullName,
        phone: details.phone,
        passwordHash,
        contractorId: await createCompany(connection, details),
        createdBy: creator?.id,
        privacyNoticeVersion: details.privacyNoticeVersion,
      });
      await insertAuditEntry(connection, {
        actor: createdBy === undefined ? user : creator,
        action: "ACCOUNT_CREATED",
        entityType: "USER",
        entityId: user.id,
        newValue: user.role,
      });
      return user;
    });
  } catch (error) {
    if (isPhoneTaken(error)) {
      throw new HttpError(409, "This mobile number is already registered");
    }
    throw error;
  }
}

async function createCompany(
  connection: Connection,
  details: AccountDetails,
): Promise<number | undefined> {
  if (details.role !== "CONTRACTOR") {
    return undefined;
  }
  if (!details.companyName) {
    throw new HttpError(400, "companyName: Required for a contractor");
  }
  return insertContractor(
    connection,
    details.companyName,
    details.contactPhone,
  );
}

// Returns the new password, which is not kept anywhere and shown only once.
export async function resetPassword(
  userId: number,
  admin: User,
  alsoDo?: (connection: Connection) => Promise<void>,
): Promise<string> {
  const password = createTemporaryPassword();
  const passwordHash = await hashPassword(password);
  await withTransaction(async (connection) => {
    await lockUser(connection, userId);
    await updatePassword(connection, userId, passwordHash);
    await endAllSessions(connection, userId);
    await insertAuditEntry(connection, {
      actor: admin,
      action: "PASSWORD_RESET",
      entityType: "USER",
      entityId: userId,
    });
    await alsoDo?.(connection);
  });
  return password;
}
