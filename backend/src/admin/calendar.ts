import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import { insertAuditEntry } from "../db/auditLog";
import {
  deleteCalendarPeriod,
  findCalendarPeriods,
  insertCalendarPeriod,
  lockCalendarPeriod,
  updateCalendarPeriod,
  type PeriodDetails,
} from "../db/calendarPeriods";
import { withConnection, withTransaction } from "../db/pool";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";

const periodBody = z
  .strictObject({
    name: z.string().trim().min(1).max(100),
    type: z.enum(["HOLIDAY", "RESTRICTED"]),
    firstDay: z.iso.date("Use a date such as 2027-01-26"),
    lastDay: z.iso.date("Use a date such as 2027-01-26"),
    appliesToHigh: z.boolean().default(false),
  })
  .refine((period) => period.firstDay <= period.lastDay, {
    path: ["lastDay"],
    message: "Must not be before the first day",
  })
  .refine((period) => period.type === "RESTRICTED" || !period.appliesToHigh, {
    path: ["appliesToHigh"],
    message: "Only for RESTRICTED, because a holiday counts for every job",
  });

export function calendarRoutes(): Router {
  const router = Router();
  router.get("/", listPeriods);
  router.post("/", addPeriod);
  router.put("/:id", changePeriod);
  router.delete("/:id", removePeriod);
  return router;
}

const listPeriods: RequestHandler = async (_req, res) => {
  res.json({ periods: await withConnection(findCalendarPeriods) });
};

const addPeriod: RequestHandler = async (req, res) => {
  const period = parseInput(periodBody, req.body);
  const id = await withTransaction(async (connection) => {
    const newId = await insertCalendarPeriod(connection, period);
    await insertAuditEntry(connection, {
      actor: currentUser(req),
      action: "CALENDAR_ADDED",
      entityType: "CALENDAR_PERIOD",
      entityId: newId,
      newValue: describe(period),
    });
    return newId;
  });
  res.status(201).json({ period: { id, ...period } });
};

const changePeriod: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  const period = parseInput(periodBody, req.body);
  await withTransaction(async (connection) => {
    const before = await lockCalendarPeriod(connection, id);
    if (!before) {
      throw new HttpError(404, "Not found");
    }
    await updateCalendarPeriod(connection, id, period);
    await insertAuditEntry(connection, {
      actor: currentUser(req),
      action: "CALENDAR_CHANGED",
      entityType: "CALENDAR_PERIOD",
      entityId: id,
      oldValue: describe(before),
      newValue: describe(period),
    });
  });
  res.json({ period: { id, ...period } });
};

const removePeriod: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  await withTransaction(async (connection) => {
    const before = await lockCalendarPeriod(connection, id);
    if (!before) {
      throw new HttpError(404, "Not found");
    }
    await deleteCalendarPeriod(connection, id);
    await insertAuditEntry(connection, {
      actor: currentUser(req),
      action: "CALENDAR_DELETED",
      entityType: "CALENDAR_PERIOD",
      entityId: id,
      oldValue: describe(before),
    });
  });
  res.status(204).end();
};

function describe(period: PeriodDetails): string {
  const { type, firstDay, lastDay, appliesToHigh, name } = period;
  const high = appliesToHigh ? ", also HIGH" : "";
  return `${type}${high}, ${firstDay} to ${lastDay}: ${name}`;
}
