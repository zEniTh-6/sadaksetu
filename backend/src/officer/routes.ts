import { Router, type RequestHandler } from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { Config, DeadlineConfig, ReportConfig } from "../config";
import {
  countIssuesToPrioritise,
  countReviewQueue,
  findIssue,
  findIssuesToPrioritise,
  findReviewQueue,
} from "../db/issues";
import type { User } from "../db/users";
import type { PriorityConfig } from "../domain/priority";
import { HttpError } from "../errors";
import { causeForm, recordRecurrenceCause } from "../trackRecord/causes";
import { idField, pageQuery, parseInput } from "../validation";
import { checkDescription, descriptionForm } from "./description";
import { assignmentRoutes } from "./assignmentRoutes";
import { needsPriority, setPriority } from "./priorities";
import { publicationRoutes } from "./publicationRoutes";
import { reinspectionRoutes } from "./reinspectionRoutes";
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
  priorityForm,
  rejectForm,
} from "./reviewForms";
import { siteCheckForm } from "./siteCheckForms";
import { siteCheckRoutes } from "./siteCheckRoutes";
import { requestSiteCheck } from "./siteChecks";
import { verificationRoutes } from "./verificationRoutes";
import { priorityView, queueView, reviewView } from "./views";

export function officerRoutes(
  config: Pick<
    Config,
    | "auth"
    | "reports"
    | "priority"
    | "deadlines"
    | "locationCheck"
    | "verification"
    | "alerts"
    | "route"
    | "trackRecord"
  >,
): Router {
  const router = Router();
  const { reports } = config;

  router.use(requireAuth(config.auth), requireRole("OFFICER"));
  router.get("/queue", getQueue(reports));
  router.get("/priorities", getPriorities(config));
  router.get("/issues/:id", async (req, res) => {
    res.json({
      issue: await loadReview(req.params.id, currentUser(req), reports),
    });
  });
  router.post("/issues/:id/accept", async (req, res) => {
    await acceptIssue(currentUser(req), parseInput(idField, req.params.id));
    res.json({
      issue: await loadReview(req.params.id, currentUser(req), reports),
    });
  });
  router.post("/issues/:id/reject", async (req, res) => {
    const reason = parseInput(rejectForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await rejectIssue(currentUser(req), id, reason);
    res.json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/link-duplicate", async (req, res) => {
    const { mainIssueId, reason } = parseInput(duplicateForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await linkDuplicate(currentUser(req), id, mainIssueId, reason);
    res.json({ issue: await loadReview(id, currentUser(req), reports) });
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
      .json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/recurrence-cause", async (req, res) => {
    const form = parseInput(causeForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await recordRecurrenceCause(currentUser(req), id, form);
    res
      .status(201)
      .json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/description", async (req, res) => {
    const { description } = parseInput(descriptionForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await checkDescription(currentUser(req), id, description, reports);
    res.json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/site-check", async (req, res) => {
    const form = parseInput(siteCheckForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await requestSiteCheck(currentUser(req), id, form);
    res
      .status(201)
      .json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/flags/:flagId/clear", async (req, res) => {
    const { reason } = parseInput(flagForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const flagId = parseInput(idField, req.params.flagId);
    await clearIssueFlag(currentUser(req), id, flagId, reason);
    res.json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.post("/issues/:id/flags/:flagId/confirm", async (req, res) => {
    const { reason } = parseInput(flagForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const flagId = parseInput(idField, req.params.flagId);
    await confirmIssueFlag(currentUser(req), id, flagId, reason);
    res.json({ issue: await loadReview(id, currentUser(req), reports) });
  });
  router.get("/issues/:id/priority", async (req, res) => {
    const id = parseInput(idField, req.params.id);
    res.json({ issue: await loadPriority(id, config) });
  });
  router.post("/issues/:id/priority", async (req, res) => {
    const choice = parseInput(priorityForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await setPriority(currentUser(req), id, choice, config.priority);
    res.json({ issue: await loadPriority(id, config) });
  });
  router.use(assignmentRoutes(config.deadlines, config.priority.names, config));
  router.use(verificationRoutes(config));
  router.use(publicationRoutes());
  router.use("/reinspections", reinspectionRoutes(config));
  router.use("/site-checks", siteCheckRoutes(config));
  return router;
}

function getQueue(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    const issues = await findReviewQueue((page - 1) * pageSize, pageSize);
    res.json({
      issues: await queueView(issues, config),
      page,
      pageSize,
      total: await countReviewQueue(),
    });
  };
}

interface PrioritySettings {
  priority: PriorityConfig;
  deadlines: DeadlineConfig;
}

function getPriorities({
  priority,
  deadlines,
}: PrioritySettings): RequestHandler {
  return async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    const issues = await findIssuesToPrioritise(
      (page - 1) * pageSize,
      pageSize,
    );
    res.json({
      issues: await priorityView(issues, priority, deadlines),
      priorityNames: priority.names,
      page,
      pageSize,
      total: await countIssuesToPrioritise(),
    });
  };
}

async function loadPriority(
  id: number,
  { priority, deadlines }: PrioritySettings,
) {
  const issue = await findIssue(id);
  if (!issue || !needsPriority(issue)) {
    throw new HttpError(404, "Not found");
  }
  const [view] = await priorityView([issue], priority, deadlines);
  return view;
}

async function loadReview(
  idParam: unknown,
  officer: User,
  config: ReportConfig,
) {
  const issue = await findIssue(parseInput(idField, idParam));
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return reviewView(issue, officer, config);
}
