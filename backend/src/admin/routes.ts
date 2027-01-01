import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { nameField, passwordField, phoneField } from "../auth/accountFields";
import { createAccount } from "../auth/accounts";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { AuthConfig } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import { findRepairMismatches } from "../db/issueFlags";
import { withTransaction } from "../db/pool";
import { revokeUserRefreshTokens } from "../db/refreshTokens";
import { lockUser, updateUser, type User } from "../db/users";
import { HttpError } from "../errors";
import { issueReference } from "../issues/views";
import { idField, parseInput } from "../validation";
import { calendarRoutes } from "./calendar";
import { contractorRoutes } from "./contractors";

const accountFields = {
  fullName: nameField,
  phone: phoneField,
  password: passwordField,
};

const newAccountBody = z.strictObject({
  role: z.enum(["OFFICER", "ADMIN"]),
  ...accountFields,
});

const accountChangeBody = z
  .strictObject({
    role: z.enum(["OFFICER", "ADMIN"]).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Nothing to change");

type AccountChange = z.infer<typeof accountChangeBody>;

export function adminRoutes(auth: AuthConfig): Router {
  const router = Router();
  router.use(requireAuth(auth), requireRole("ADMIN"));
  router.post("/users", createUser);
  router.patch("/users/:id", changeUser);
  router.get("/repair-mismatches", listRepairMismatches);
  router.use("/contractors", contractorRoutes());
  router.use("/calendar", calendarRoutes());
  return router;
}

// Repairs that an Officer did not find on site.
const listRepairMismatches: RequestHandler = async (_req, res) => {
  const mismatches = await findRepairMismatches();
  res.json({
    mismatches: mismatches.map((mismatch) => ({
      ...mismatch,
      reference: issueReference(mismatch.issueId),
    })),
  });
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
  if (id === admin.id) {
    throw new HttpError(409, "You cannot change your own account");
  }
  res.json({ user: await changeAccount(id, change, admin) });
};

function changeAccount(
  id: number,
  change: AccountChange,
  admin: User,
): Promise<User> {
  return withTransaction(async (connection) => {
    const before = await lockUser(connection, id);
    if (!before) {
      throw new HttpError(404, "Not found");
    }
    if (before.role === "CONTRACTOR" && change.isActive !== undefined) {
      throw new HttpError(409, "Use /admin/contractors for a contractor");
    }
    const after: User = { ...before, ...change };
    const roleChanged = after.role !== before.role;

    if (roleChanged && !["OFFICER", "ADMIN"].includes(before.role)) {
      throw new HttpError(409, "Only officers and admins can change role");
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
        await revokeUserRefreshTokens(connection, id);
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
