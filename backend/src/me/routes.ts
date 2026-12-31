import { Router, type RequestHandler } from "express";
import { currentUser, requireAuth } from "../auth/middleware";
import type { AuthConfig, DeadlineConfig } from "../config";
import { countNotifications, findNotifications } from "../db/notifications";
import { contractorJobRoutes } from "./assignments";
import { pageQuery, parseInput } from "../validation";

export function meRoutes({
  auth,
  deadlines,
}: {
  auth: AuthConfig;
  deadlines: DeadlineConfig;
}): Router {
  const router = Router();
  router.use(requireAuth(auth));
  router.get("/notifications", listNotifications);
  router.use("/assignments", contractorJobRoutes(deadlines));
  return router;
}

const listNotifications: RequestHandler = async (req, res) => {
  const { page, pageSize } = parseInput(pageQuery, req.query);
  const userId = currentUser(req).id;
  res.json({
    notifications: await findNotifications(
      userId,
      (page - 1) * pageSize,
      pageSize,
    ),
    page,
    pageSize,
    total: await countNotifications(userId),
  });
};
