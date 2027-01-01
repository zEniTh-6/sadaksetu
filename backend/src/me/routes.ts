import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { AuthConfig } from "../config";
import {
  countNotifications,
  findNotifications,
  markRead,
  markReadUpTo,
  type Notification,
} from "../db/notifications";
import { withTransaction } from "../db/pool";
import { findUserWard, setUserWard } from "../db/wards";
import { wardNumbers } from "../domain/wards";
import { HttpError } from "../errors";
import { issueReference } from "../issues/views";
import { idField, MAX_ID, pageQuery, parseInput } from "../validation";

const listQuery = pageQuery.extend({
  show: z.enum(["all", "unread"]).default("all"),
});

// The newest message that the person has seen, so that one that arrives in the
// meantime stays unread.
const readAllBody = z.strictObject({
  lastId: z.number().int().positive().max(MAX_ID),
});

export function meRoutes(auth: AuthConfig): Router {
  const router = Router();
  router.use(requireAuth(auth));
  router.get("/notifications", listNotifications);
  router.get("/notifications/unread-count", countUnread);
  router.post("/notifications/read", readAll);
  router.post("/notifications/:id/read", readOne);
  router.get("/ward", requireRole("CITIZEN"), getWard);
  router.put("/ward", requireRole("CITIZEN"), chooseWard);
  return router;
}

const listNotifications: RequestHandler = async (req, res) => {
  const { show, page, pageSize } = parseInput(listQuery, req.query);
  const userId = currentUser(req).id;
  const found = await findNotifications(
    userId,
    show,
    (page - 1) * pageSize,
    pageSize,
  );
  res.json({
    notifications: found.map(notificationView),
    page,
    pageSize,
    total: await countNotifications(userId, show),
    unread: await countNotifications(userId, "unread"),
  });
};

// A supporter gets a message about the report of someone else, so nothing that
// the reporter wrote belongs here.
function notificationView({ issue, ...notification }: Notification) {
  const { issueId } = notification;
  return {
    ...notification,
    issue:
      issue && issueId !== null
        ? { reference: issueReference(issueId), ...issue }
        : null,
  };
}

const countUnread: RequestHandler = async (req, res) => {
  res.json({ unread: await countNotifications(currentUser(req).id, "unread") });
};

const readAll: RequestHandler = async (req, res) => {
  const { lastId } = parseInput(readAllBody, req.body);
  const userId = currentUser(req).id;
  await withTransaction((connection) =>
    markReadUpTo(connection, userId, lastId),
  );
  res.json({ unread: await countNotifications(userId, "unread") });
};

const readOne: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const userId = currentUser(req).id;
  if (
    !(await withTransaction((connection) => markRead(connection, userId, id)))
  ) {
    throw new HttpError(404, "Not found");
  }
  res.json({ unread: await countNotifications(userId, "unread") });
};

const wardBody = z.strictObject({
  wardNumber: z.number().int().min(1).max(999),
});

// Empty wards means that SMKC has not given the outlines yet.
const getWard: RequestHandler = async (req, res) => {
  res.json(await readWard(currentUser(req).id));
};

const chooseWard: RequestHandler = async (req, res) => {
  const { wardNumber } = parseInput(wardBody, req.body);
  if (!wardNumbers().includes(wardNumber)) {
    throw new HttpError(400, "Choose a ward from the list.");
  }
  const userId = currentUser(req).id;
  await withTransaction((connection) =>
    setUserWard(connection, userId, wardNumber),
  );
  res.json(await readWard(userId));
};

export async function readWard(userId: number) {
  const wards = wardNumbers();
  const chosen = await findUserWard(userId);
  return {
    wards,
    wardNumber: chosen !== null && wards.includes(chosen) ? chosen : null,
  };
}
