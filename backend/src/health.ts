import type { RequestHandler } from "express";
import { pingDatabase } from "./db/health";
import { describeError } from "./errors";

export const getHealth: RequestHandler = async (_req, res) => {
  try {
    await pingDatabase();
    res.json({ ok: true, database: "up" });
  } catch (error) {
    console.error("Database health check failed:", describeError(error));
    res.status(503).json({ ok: false, database: "down" });
  }
};
