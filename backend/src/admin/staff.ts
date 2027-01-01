import { Router, type RequestHandler } from "express";
import type { Connection } from "oracledb";
import { z } from "zod";
import { nameField, passwordField, phoneField } from "../auth/accountFields";
import { createAccount, resetPassword } from "../auth/accounts";
import { currentUser } from "../auth/middleware";
import {
  findAllOpenAssignments,
  findOfficerJobs,
  findOpenAssignment,
  setJobOfficer,
} from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import { lockIssue } from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withConnection, withTransaction } from "../db/pool";
import { endAllSessions } from "../db/refreshTokens";
import {
  findActiveAdmins,
  findStaff,
  findUserById,
  lockUser,
  lockUserAndAdmins,
  updateUser,
  type User,
} from "../db/users";
import { HttpError } from "../errors";
import { reasonField } from "../officer/reviewForms";
import { idField, MAX_ID, parseInput } from "../validation";

const newAccountBody = z.strictObject({
  role: z.enum(["OFFICER", "ADMIN"]),
  fullName: nameField,
  phone: phoneField,
  password: passwordField,
});

const accountChangeBody = z
  .strictObject({
    role: z.enum(["OFFICER", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Nothing to change");

type AccountChange = z.infer<typeof accountChangeBody>;

const handOverBody = z.strictObject({
  officerId: z.number().int().positive().max(MAX_ID),
  reason: reasonField,
});

const STAFF_ROLES = ["OFFICER", "ADMIN"];

export function staffRoutes(): Router {
  const router = Router();
  router.get("/", listStaff);
  router.post("/", createUser);
  router.patch("/:id", changeUser);
  router.post("/:id/reset-password", resetStaffPassword);
  router.post("/:id/hand-over", handOver);
  return router;
}

const listStaff: RequestHandler = async (_req, res) => {
  const staff = await withConnection(async (connection) => {
    const jobs = await findAllOpenAssignments(connection);
    return [...(await findStaff(connection)).values()].map(
      ({ id, role, fullName, phone, isActive }) => ({
        id,
        role,
        fullName,
        phone,
        isActive,
        openJobs: jobs.filter(({ officerId }) => officerId === id).length,
      }),
    );
  });
  res.json({ staff });
};

const createUser: RequestHandler = async (req, res) => {
  const details = parseInput(newAccountBody, req.body);
  const user = await createAccount(details, currentUser(req));
  res.status(201).json({ user });
};

const changeUser: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const change = parseInput(accountChangeBody, req.body);
  const admin = currentUser(req);
  refuseOwnAccount(id, admin);
  res.json({ user: await changeAccount(id, change, admin) });
};

function refuseOwnAccount(id: number, admin: User): void {
  if (id === admin.id) {
    throw new HttpError(409, "You cannot change your own account");
  }
}

function changeAccount(
  id: number,
  change: AccountChange,
  admin: User,
): Promise<User> {
  return withTransaction(async (connection) => {
    const locked = await lockUserAndAdmins(connection, id);
    const before = locked.find((user) => user.id === id);
    if (!before) {
      throw new HttpError(404, "Not found");
    }
    if (before.role === "CONTRACTOR" && change.isActive !== undefined) {
      throw new HttpError(409, "Use /admin/contractors for a contractor");
    }
    const after: User = { ...before, ...change };
    const roleChanged = after.role !== before.role;

    if (roleChanged && !STAFF_ROLES.includes(before.role)) {
      throw new HttpError(409, "Only officers and admins can change role");
    }
    const wasActiveAdmin = (user: User) =>
      user.role === "ADMIN" && user.isActive;
    if (
      wasActiveAdmin(before) &&
      !wasActiveAdmin(after) &&
      !locked.some((user) => user.id !== id && wasActiveAdmin(user))
    ) {
      throw new HttpError(409, "At least one active Admin has to remain.");
    }
    await updateUser(connection, after);

    if (roleChanged) {
      await insertAuditEntry(connection, {
        actor: admin,
        action: "ROLE_CHANGED",
        entityType: "USER",
        entityId: id,
        oldValue: before.role,
        newValue: after.role,
      });
    }
    if (after.isActive !== before.isActive) {
      if (!after.isActive) {
        await endAllSessions(connection, id);
      }
      await insertAuditEntry(connection, {
        actor: admin,
        action: after.isActive ? "ACCOUNT_ENABLED" : "ACCOUNT_DISABLED",
        entityType: "USER",
        entityId: id,
      });
    }
    return after;
  });
}

const resetStaffPassword: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const admin = currentUser(req);
  refuseOwnAccount(id, admin);
  const user = await findUserById(id);
  if (!user || !STAFF_ROLES.includes(user.role)) {
    throw new HttpError(404, "Not found");
  }
  const temporaryPassword = await resetPassword(
    id,
    admin,
    user.role === "ADMIN"
      ? (connection) => tellOtherAdmins(connection, admin, user)
      : undefined,
  );
  res.set("Cache-Control", "no-store").json({ temporaryPassword });
};

async function tellOtherAdmins(
  connection: Connection,
  admin: User,
  user: User,
): Promise<void> {
  for (const userId of await findActiveAdmins(connection)) {
    if (userId !== admin.id) {
      await insertNotification(connection, {
        userId,
        eventType: "ADMIN_PASSWORD_RESET",
        message: `${admin.fullName} reset the password of ${user.fullName}.`,
      });
    }
  }
}

const handOver: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const { officerId, reason } = parseInput(handOverBody, req.body);
  if (id === officerId) {
    throw new HttpError(409, "Choose another Officer.");
  }
  res.json({
    jobs: await handOverJobs(currentUser(req), id, officerId, reason),
  });
};

// All open jobs, also if the Officer stays active, such as before a leave.
function handOverJobs(
  admin: User,
  fromId: number,
  toId: number,
  reason: string,
): Promise<number> {
  return withTransaction(async (connection) => {
    const staff = await findStaff(connection);
    const from = staff.get(fromId);
    if (!from) {
      throw new HttpError(404, "Not found");
    }
    const to = await lockUser(connection, toId);
    if (to?.role !== "OFFICER" || !to.isActive) {
      throw new HttpError(409, "Choose an active Officer.");
    }
    const jobs = await findOfficerJobs(connection, fromId);
    // Always in the same order, so that nobody blocks each other.
    jobs.sort((a, b) => a.issueId - b.issueId);
    let count = 0;
    for (const { id, issueId } of jobs) {
      await lockIssue(connection, issueId);
      const job = await findOpenAssignment(connection, issueId);
      if (job?.id !== id || job.officerId !== fromId) {
        continue;
      }
      await setJobOfficer(connection, id, toId);
      await insertAuditEntry(connection, {
        actor: admin,
        action: "JOB_HANDED_OVER",
        entityType: "ASSIGNMENT",
        entityId: id,
        issueId,
        oldValue: from.fullName,
        newValue: to.fullName,
        reason,
      });
      count++;
    }
    if (count === 0) {
      throw new HttpError(409, "This person has no open jobs.");
    }
    await insertNotification(connection, {
      userId: toId,
      eventType: "JOBS_HANDED_OVER",
      message: reason,
      jobCount: count,
    });
    return count;
  });
}
