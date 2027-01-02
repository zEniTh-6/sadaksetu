import { Router, type RequestHandler } from "express";
import { currentUser } from "../auth/middleware";
import type { DeadlineConfig } from "../config";
import { findContractors } from "../db/contractors";
import { isPhotoHidden, readEvidencePhoto } from "../db/issuePhotos";
import {
  countIssuesToAssign,
  findIssue,
  findIssuesToAssign,
} from "../db/issues";
import type { User } from "../db/users";
import type { PriorityConfig } from "../domain/priority";
import { HttpError } from "../errors";
import { sendImage } from "../issues/sendImage";
import { getTrackRecord } from "../trackRecord/routes";
import { recordFigures, type RecordSettings } from "../trackRecord/views";
import { idField, pageQuery, parseInput } from "../validation";
import {
  assignForm,
  clockForm,
  deadlineForm,
  reassignForm,
} from "./assignmentForms";
import {
  assignIssue,
  isAssignable,
  moveDeadline,
  pauseDeadline,
  reassignIssue,
  resumeDeadline,
} from "./assignments";
import { assignmentQueueView, assignmentView } from "./assignmentViews";

export function assignmentRoutes(
  deadlines: DeadlineConfig,
  priorityNames: PriorityConfig["names"],
  recordSettings: RecordSettings,
): Router {
  const router = Router();

  router.get("/assignments", async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    const issues = await findIssuesToAssign((page - 1) * pageSize, pageSize);
    res.json({
      issues: await assignmentQueueView(issues, deadlines),
      priorityNames,
      page,
      pageSize,
      total: await countIssuesToAssign(),
    });
  });
  router.get("/contractors", async (_req, res) => {
    const contractors = await findContractors();
    const figuresOf = await recordFigures(recordSettings);
    res.json({
      contractors: contractors
        .filter((contractor) => contractor.isActive)
        .map(({ id, companyName, contactPhone, openJobs }) => ({
          id,
          companyName,
          contactPhone,
          openJobs,
          figures: figuresOf(id),
        })),
    });
  });
  router.get("/contractors/:id/record", getTrackRecord(recordSettings));
  router.get("/issues/:id/assignment", async (req, res) => {
    res.json(
      await loadAssignment(
        currentUser(req),
        parseInput(idField, req.params.id),
      ),
    );
  });
  router.get("/issues/:id/photos/:photoId", sendEvidence("photo"));
  router.get(
    "/issues/:id/photos/:photoId/thumbnail",
    sendEvidence("thumbnail"),
  );
  router.post("/issues/:id/assign", async (req, res) => {
    const form = parseInput(assignForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await assignIssue(currentUser(req), id, form, deadlines);
    res.status(201).json(await loadAssignment(currentUser(req), id));
  });
  router.post("/issues/:id/reassign", async (req, res) => {
    const form = parseInput(reassignForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await reassignIssue(currentUser(req), id, form, deadlines);
    res.status(201).json(await loadAssignment(currentUser(req), id));
  });
  router.post("/issues/:id/deadline", async (req, res) => {
    const { deadline, reason } = parseInput(deadlineForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await moveDeadline(currentUser(req), id, deadline, reason, deadlines);
    res.json(await loadAssignment(currentUser(req), id));
  });
  router.post("/issues/:id/deadline/pause", async (req, res) => {
    const { reason } = parseInput(clockForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await pauseDeadline(currentUser(req), id, reason);
    res.json(await loadAssignment(currentUser(req), id));
  });
  router.post("/issues/:id/deadline/resume", async (req, res) => {
    const { reason } = parseInput(clockForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    await resumeDeadline(currentUser(req), id, reason, deadlines);
    res.json(await loadAssignment(currentUser(req), id));
  });
  return router;

  async function loadAssignment(officer: User, id: number) {
    const issue = await findIssue(id);
    if (!issue || !isAssignable(issue)) {
      throw new HttpError(404, "Not found");
    }
    return {
      issue: await assignmentView(issue, officer.id, deadlines),
      priorityNames,
    };
  }
}

function sendEvidence(size: "photo" | "thumbnail"): RequestHandler {
  return async (req, res) => {
    const id = parseInput(idField, req.params.id);
    const photoId = parseInput(idField, req.params.photoId);
    if (await isPhotoHidden(currentUser(req).id, id, photoId)) {
      throw new HttpError(403, "Take your own site photo first.");
    }
    const image = await readEvidencePhoto(id, photoId, size);
    if (!image) {
      throw new HttpError(404, "Not found");
    }
    sendImage(res, image.content, image.mimeType);
  };
}
