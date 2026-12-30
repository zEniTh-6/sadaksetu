import { Router, type RequestHandler } from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { AuthConfig, ReportConfig } from "../config";
import { countReviewQueue, findIssue, findReviewQueue } from "../db/issues";
import { HttpError } from "../errors";
import { idField, pageQuery, parseInput } from "../validation";
import {
  acceptIssue,
  clearIssueFlag,
  confirmIssueFlag,
  linkDuplicate,
  rejectIssue,
  requestInfo,
} from "./review";
import {
  duplicateForm,
  flagForm,
  infoRequestForm,
  rejectForm,
} from "./reviewForms";
import { queueView, reviewView } from "./views";

export function officerRoutes(config: {
  auth: AuthConfig;
  reports: ReportConfig;
}): Router {
  const router = Router();
  const radiusM = config.reports.duplicateRadiusM;

  router.use(requireAuth(config.auth), requireRole("OFFICER"));
  router.get("/queue", getQueue);
  router.get("/issues/:id", async (req, res) => {
    res.json({ issue: await loadReview(req.params.id, radiusM) });
  });
  router.post("/issues/:id/accept", async (req, res) => {
    await acceptIssue(currentUser(req), parseInput(idField, req.params.id));
    res.json({ issue: await loadReview(req.params.id, radiusM) });
  });
  router.post("/issues/:id/reject", async (req, res) => {
    const reason = parseInput(rejectForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await rejectIssue(currentUser(req), id, reason);
    res.json({ issue: await loadReview(id, radiusM) });
  });
  router.post("/issues/:id/link-duplicate", async (req, res) => {
    const { mainIssueId, reason } = parseInput(duplicateForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await linkDuplicate(currentUser(req), id, mainIssueId, reason);
    res.json({ issue: await loadReview(id, radiusM) });
  });
  router.post("/issues/:id/request-info", async (req, res) => {
    const form = parseInput(infoRequestForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const { isNew } = await requestInfo(
      currentUser(req),
      id,
      form.message,
      form.clientRequestId,
    );
    res
      .status(isNew ? 201 : 200)
      .json({ issue: await loadReview(id, radiusM) });
  });
  router.post("/issues/:id/flags/:flagId/clear", async (req, res) => {
    const { reason } = parseInput(flagForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const flagId = parseInput(idField, req.params.flagId);
    await clearIssueFlag(currentUser(req), id, flagId, reason);
    res.json({ issue: await loadReview(id, radiusM) });
  });
  router.post("/issues/:id/flags/:flagId/confirm", async (req, res) => {
    const { reason } = parseInput(flagForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const flagId = parseInput(idField, req.params.flagId);
    await confirmIssueFlag(currentUser(req), id, flagId, reason);
    res.json({ issue: await loadReview(id, radiusM) });
  });
  return router;
}

const getQueue: RequestHandler = async (req, res) => {
  const { page, pageSize } = parseInput(pageQuery, req.query);
  const issues = await findReviewQueue((page - 1) * pageSize, pageSize);
  res.json({
    issues: await queueView(issues),
    page,
    pageSize,
    total: await countReviewQueue(),
  });
};

async function loadReview(idParam: unknown, radiusM: number) {
  const issue = await findIssue(parseInput(idField, idParam));
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return reviewView(issue, radiusM);
}
