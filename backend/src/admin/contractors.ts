import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { nameField, passwordField, phoneField } from "../auth/accountFields";
import { createAccount, resetPassword } from "../auth/accounts";
import { currentUser } from "../auth/middleware";
import { insertAuditEntry, type AuditEntry } from "../db/auditLog";
import {
  findContractors,
  lockContractor,
  updateContractor,
  type Contractor,
} from "../db/contractors";
import { withTransaction } from "../db/pool";
import { endAllSessions, endSession, findSessions } from "../db/refreshTokens";
import { lockUser, updateUser, type User } from "../db/users";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";

const companyName = z.string().trim().min(2).max(200);

const newContractorBody = z.strictObject({
  companyName,
  contactPhone: phoneField.optional(),
  fullName: nameField,
  phone: phoneField,
  password: passwordField,
});

const contractorChangeBody = z
  .strictObject({
    companyName: companyName.optional(),
    contactPhone: phoneField.nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Nothing to change");

type ContractorChange = z.infer<typeof contractorChangeBody>;

export function contractorRoutes(): Router {
  const router = Router();
  router.get("/", listContractors);
  router.post("/", createContractor);
  router.patch("/:id", changeContractor);
  router.post("/:id/reset-password", resetContractorPassword);
  router.get("/:id/sessions", listSessions);
  router.post("/:id/sessions/end-all", endSessions);
  router.post("/:id/sessions/:sessionId/end", endOneSession);
  return router;
}

const listContractors: RequestHandler = async (_req, res) => {
  res.json({ contractors: await findContractors() });
};

const createContractor: RequestHandler = async (req, res) => {
  const details = parseInput(newContractorBody, req.body);
  const { contractorId } = await createAccount(
    { role: "CONTRACTOR", ...details },
    currentUser(req),
  );
  const contractors = await findContractors();
  res.status(201).json({
    contractor: contractors.find(({ id }) => id === contractorId),
  });
};

const changeContractor: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const change = parseInput(contractorChangeBody, req.body);
  res.json({ contractor: await saveChange(id, change, currentUser(req)) });
};

async function requireAccount(req: Request): Promise<number> {
  const id = parseInput(idField, req.params.id);
  const contractor = (await findContractors()).find((own) => own.id === id);
  if (!contractor) {
    throw new HttpError(404, "Not found");
  }
  return contractor.account.id;
}

const resetContractorPassword: RequestHandler = async (req, res) => {
  const userId = await requireAccount(req);
  const temporaryPassword = await resetPassword(userId, currentUser(req));
  res.set("Cache-Control", "no-store").json({ temporaryPassword });
};

const listSessions: RequestHandler = async (req, res) => {
  res.json({ sessions: await findSessions(await requireAccount(req)) });
};

const endSessions: RequestHandler = async (req, res) => {
  const userId = await requireAccount(req);
  await withTransaction(async (connection) => {
    await endAllSessions(connection, userId);
    await insertAuditEntry(connection, {
      actor: currentUser(req),
      action: "ALL_SESSIONS_ENDED",
      entityType: "USER",
      entityId: userId,
    });
  });
  res.json({ sessions: await findSessions(userId) });
};

const endOneSession: RequestHandler = async (req, res) => {
  const userId = await requireAccount(req);
  const sessionId = parseInput(idField, req.params.sessionId);
  await withTransaction(async (connection) => {
    if (!(await endSession(connection, userId, sessionId))) {
      throw new HttpError(404, "This session has already ended.");
    }
    await insertAuditEntry(connection, {
      actor: currentUser(req),
      action: "SESSION_ENDED",
      entityType: "USER",
      entityId: userId,
    });
  });
  res.json({ sessions: await findSessions(userId) });
};

function saveChange(
  id: number,
  change: ContractorChange,
  admin: User,
): Promise<Contractor> {
  return withTransaction(async (connection) => {
    const before = await lockContractor(connection, id);
    if (!before) {
      throw new HttpError(404, "Not found");
    }
    const after: Contractor = { ...before, ...change };
    if (before.isActive && !after.isActive && before.openJobs > 0) {
      throw new HttpError(
        409,
        "This contractor still has open jobs. Reassign them first.",
      );
    }
    await updateContractor(connection, after);

    const audit = (
      entry: Pick<AuditEntry, "action" | "oldValue" | "newValue">,
    ) =>
      insertAuditEntry(connection, {
        actor: admin,
        entityType: "CONTRACTOR",
        entityId: id,
        ...entry,
      });
    if (after.companyName !== before.companyName) {
      await audit({
        action: "CONTRACTOR_RENAMED",
        oldValue: before.companyName,
        newValue: after.companyName,
      });
    }
    if (after.contactPhone !== before.contactPhone) {
      await audit({ action: "CONTRACTOR_PHONE_CHANGED" });
    }
    if (after.isActive !== before.isActive) {
      const account = (await lockUser(connection, before.account.id))!;
      await updateUser(connection, { ...account, isActive: after.isActive });
      if (!after.isActive) {
        await endAllSessions(connection, account.id);
      }
      await audit({
        action: after.isActive ? "CONTRACTOR_ENABLED" : "CONTRACTOR_DISABLED",
      });
    }
    return after;
  });
}
