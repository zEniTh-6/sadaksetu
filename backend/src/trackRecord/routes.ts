import { Router, type RequestHandler } from "express";
import { currentUser } from "../auth/middleware";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";
import { causeForm, recordDisputeCause, recordRecurrenceCause } from "./causes";
import { trackRecordView, type RecordSettings } from "./views";

// For an Officer and for an Admin.
export function getTrackRecord(settings: RecordSettings): RequestHandler {
  return async (req, res) => {
    const id = parseInput(idField, req.params.id);
    const record = await trackRecordView(id, settings, "STAFF");
    if (!record) {
      throw new HttpError(404, "Not found");
    }
    res.json({ record });
  };
}

// An Admin adds a missing cause or corrects one.
export function causeRoutes(): Router {
  const router = Router();
  router.post("/recurrence/:issueId", async (req, res) => {
    await recordRecurrenceCause(
      currentUser(req),
      parseInput(idField, req.params.issueId),
      parseInput(causeForm, req.body ?? {}),
    );
    res.status(204).end();
  });
  router.post("/dispute/:disputeId", async (req, res) => {
    await recordDisputeCause(
      currentUser(req),
      parseInput(idField, req.params.disputeId),
      parseInput(causeForm, req.body ?? {}),
    );
    res.status(204).end();
  });
  return router;
}
