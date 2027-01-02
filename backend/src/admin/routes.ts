import { Router } from "express";
import { requireAuth, requireRole } from "../auth/middleware";
import type { Config } from "../config";
import { auditLogRoutes } from "./auditLog";
import { calendarRoutes } from "./calendar";
import { contractorRoutes } from "./contractors";
import { disputeRoutes } from "./disputeRoutes";
import { escalationRoutes } from "./escalations";
import { overviewRoutes } from "./overview";
import { rejectionRoutes } from "./rejections";
import { repairRoutes, type RepairSettings } from "./repairRoutes";
import { causeRoutes, getTrackRecord } from "../trackRecord/routes";
import { staffRoutes } from "./staff";

export function adminRoutes(
  config: RepairSettings &
    Pick<
      Config,
      | "auth"
      | "priority"
      | "locationCheck"
      | "supervision"
      | "reports"
      | "trackRecord"
    >,
): Router {
  const router = Router();
  router.use(requireAuth(config.auth), requireRole("ADMIN"));
  router.use("/", overviewRoutes(config));
  router.use("/users", staffRoutes());
  router.use("/repairs", repairRoutes(config));
  router.use("/rejections", rejectionRoutes(config));
  router.use("/disputes", disputeRoutes(config));
  router.use("/escalations", escalationRoutes(config));
  router.use("/audit-log", auditLogRoutes());
  router.get("/contractors/:id/record", getTrackRecord(config));
  router.use("/causes", causeRoutes());
  router.use("/contractors", contractorRoutes());
  router.use("/calendar", calendarRoutes());
  return router;
}
