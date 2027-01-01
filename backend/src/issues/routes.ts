import { Router, type RequestHandler } from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { AuthConfig, ReportConfig } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import { readReportPhoto, readReportThumbnail } from "../db/issuePhotos";
import {
  findIssue,
  findIssuesByReporter,
  lockIssue,
  type Issue,
} from "../db/issues";
import { insertSupport, isAlreadySupported } from "../db/issueSupports";
import { withConnection, withTransaction } from "../db/pool";
import { findPublicPhotos } from "../db/publicPhotos";
import type { User } from "../db/users";
import { isActive } from "../domain/issueStatus";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";
import { feedbackRoutes } from "./feedbackRoutes";
import { findActiveIssuesNear } from "./nearby";
import { uploadPhoto } from "./photo";
import { keepPhoto, photoDoubtView, replacePhoto } from "./photoDoubt";
import { nearbyQuery, newPhotoForm, reportForm } from "./reportForm";
import { sendImage } from "./sendImage";
import { submitReport } from "./reports";
import { nearbyView, ownReportView, reporterView, staffView } from "./views";

export function issueRoutes(config: {
  auth: AuthConfig;
  reports: ReportConfig;
}): Router {
  const router = Router();
  const citizenOnly = requireRole("CITIZEN");
  const citizenOrStaff = requireRole("CITIZEN", "OFFICER", "ADMIN");

  router.use(requireAuth(config.auth));
  router.post(
    "/",
    citizenOnly,
    uploadPhoto(config.reports.maxPhotoBytes),
    createReport(config.reports),
  );
  router.get("/nearby", citizenOnly, listNearby(config.reports));
  router.get("/mine", citizenOnly, listMine);
  router.get("/:id", citizenOrStaff, getIssue(config.reports));
  router.get("/:id/photo", citizenOrStaff, getPhoto);
  router.get("/:id/thumbnail", citizenOrStaff, getThumbnail);
  router.post(
    "/:id/photo",
    citizenOnly,
    uploadPhoto(config.reports.maxPhotoBytes),
    sendNewPhoto(config.reports),
  );
  router.post("/:id/keep-photo", citizenOnly, sendKeepPhoto);
  router.post("/:id/support", citizenOnly, supportIssue);
  router.use("/:id/feedback", feedbackRoutes(config.reports));
  return router;
}

function createReport(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const receivedAt = new Date();
    const citizen = currentUser(req);
    const form = parseInput(reportForm, req.body ?? {});
    const { issueId, isNew } = await submitReport(
      citizen,
      form,
      req.file?.buffer,
      receivedAt,
      config,
    );
    res.status(isNew ? 201 : 200).json({ issue: await loadReport(issueId) });
  };
}

function sendNewPhoto(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const receivedAt = new Date();
    const id = parseInput(idField, req.params.id);
    const isNew = await replacePhoto(
      currentUser(req),
      id,
      parseInput(newPhotoForm, req.body ?? {}),
      req.file?.buffer,
      receivedAt,
      config,
    );
    res.status(isNew ? 201 : 200).json({ issue: await loadReport(id) });
  };
}

const sendKeepPhoto: RequestHandler = async (req, res) => {
  const id = parseInput(idField, req.params.id);
  await keepPhoto(currentUser(req), id);
  res.json({ issue: await loadReport(id) });
};

// Only the reporter reads that the photo may not show a road.
async function loadReport(issueId: number) {
  const issue = await findExistingIssue(issueId);
  return {
    ...(await reporterView(issue)),
    photoDoubt: await photoDoubtView(issue),
  };
}

function listNearby(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const { lat, lng } = parseInput(nearbyQuery, req.query);
    const from = { latitude: lat, longitude: lng };
    const issues = await findActiveIssuesNear(from, config.duplicateRadiusM);
    const citizenId = currentUser(req).id;
    const visible = issues.filter(
      (issue) => issue.reporterId === citizenId || issue.status !== "REPORTED",
    );
    const photos = await withConnection((connection) =>
      findPublicPhotos(
        connection,
        visible.map(({ id }) => id),
      ),
    );
    res.json({
      issues: visible.map((issue) =>
        nearbyView(issue, from, citizenId, photos.get(issue.id)?.before),
      ),
    });
  };
}

const listMine: RequestHandler = async (req, res) => {
  const issues = await findIssuesByReporter(currentUser(req).id);
  res.json({ issues: issues.map(ownReportView) });
};

function getIssue({ recurrence }: ReportConfig): RequestHandler {
  return async (req, res) => {
    const user = currentUser(req);
    const issue = await findReadableIssue(req.params.id, user);
    res.json({
      issue: await (isStaff(user)
        ? staffView(issue, user, recurrence)
        : loadReport(issue.id)),
    });
  };
}

const getPhoto: RequestHandler = async (req, res) => {
  const issue = await findReadableIssue(req.params.id, currentUser(req));
  const photo = await readReportPhoto(issue.id);
  if (!photo) {
    throw new HttpError(404, "Not found");
  }
  sendImage(res, photo.content, photo.mimeType);
};

const getThumbnail: RequestHandler = async (req, res) => {
  const issue = await findReadableIssue(req.params.id, currentUser(req));
  const thumbnail = await readReportThumbnail(issue.id);
  if (!thumbnail) {
    throw new HttpError(404, "Not found");
  }
  sendImage(res, thumbnail, "image/jpeg");
};

const supportIssue: RequestHandler = async (req, res) => {
  const citizen = currentUser(req);
  const issue = await findExistingIssue(parseInput(idField, req.params.id));
  if (issue.reporterId === citizen.id) {
    throw new HttpError(409, "You reported this problem yourself.");
  }
  const isNew = await saveSupport(issue.id, citizen);
  const { supportCount } = await findExistingIssue(issue.id);
  res.status(isNew ? 201 : 200).json({ supportCount });
};

async function saveSupport(issueId: number, citizen: User): Promise<boolean> {
  try {
    await withTransaction(async (connection) => {
      // Locked, so that an Officer cannot close the issue at the same moment.
      const issue = await lockIssue(connection, issueId);
      if (!issue || !isActive(issue) || issue.status === "REPORTED") {
        throw new HttpError(404, "Not found");
      }
      const supportId = await insertSupport(connection, issueId, citizen.id);
      await insertAuditEntry(connection, {
        actor: citizen,
        action: "ISSUE_SUPPORTED",
        entityType: "ISSUE_SUPPORT",
        entityId: supportId,
        issueId,
      });
    });
    return true;
  } catch (error) {
    if (isAlreadySupported(error)) {
      return false;
    }
    throw error;
  }
}

function isStaff(user: User): boolean {
  return user.role === "OFFICER" || user.role === "ADMIN";
}

function canRead(user: User, issue: Issue): boolean {
  return isStaff(user) || issue.reporterId === user.id;
}

async function findExistingIssue(id: number): Promise<Issue> {
  const issue = await findIssue(id);
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return issue;
}

// Someone else's issue looks the same as one that does not exist.
async function findReadableIssue(idParam: unknown, user: User): Promise<Issue> {
  const issue = await findExistingIssue(parseInput(idField, idParam));
  if (!canRead(user, issue)) {
    throw new HttpError(404, "Not found");
  }
  return issue;
}
