import { Router, type RequestHandler } from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import { limitByUser } from "../auth/limits";
import type { AiConfig, AuthConfig, ReportConfig } from "../config";
import { readReportPhoto, readReportThumbnail } from "../db/issuePhotos";
import {
  findIssue,
  findIssuesByReporter,
  findOpenPlacesInBox,
  type Issue,
} from "../db/issues";
import { withConnection } from "../db/pool";
import { findPublicPhotos } from "../db/publicPhotos";
import { readRecording } from "../db/recordings";
import { findOpenCheckOf } from "../db/siteChecks";
import type { User } from "../db/users";
import { boxAround, distanceM } from "../domain/geo";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";
import { addDetails, addedDetailsView, detailForm } from "./addedDetails";
import { feedbackRoutes } from "./feedbackRoutes";
import { findActiveIssuesNear } from "./nearby";
import { readFiles, uploadPhoto, uploadRecording, uploadReport } from "./photo";
import { keepPhoto, photoCheckView, replacePhoto } from "./photoDoubt";
import { nearbyQuery, newPhotoForm, reportForm } from "./reportForm";
import { maxRecordingBytes } from "./recording";
import { sendImage, sendUncached } from "./sendImage";
import { speechToText } from "./speechToText";
import { submitReport } from "./reports";
import { saveSupport } from "./supports";
import { nearbyView, ownReportView, reporterView, staffView } from "./views";
import { withdrawForm, withdrawReport } from "./withdraw";

const HOUR_MS = 60 * 60 * 1000;
const AROUND_M = 2000;
const MAX_AROUND = 500;

export function issueRoutes(config: {
  auth: AuthConfig;
  reports: ReportConfig;
  ai: AiConfig | null;
}): Router {
  const router = Router();
  const { voice } = config.reports;
  const maxRecording = maxRecordingBytes(voice.maxSeconds);
  const citizenOnly = requireRole("CITIZEN");
  const citizenOrStaff = requireRole("CITIZEN", "OFFICER", "ADMIN");

  router.use(requireAuth(config.auth));
  router.post(
    "/",
    citizenOnly,
    uploadReport(config.reports.maxPhotoBytes, maxRecording),
    createReport(config.reports),
  );
  router.post(
    "/speech-to-text",
    citizenOnly,
    limitByUser({ limit: voice.textsPerHour, windowMs: HOUR_MS }),
    uploadRecording(maxRecording),
    speechToText(voice, config.ai),
  );
  router.get("/nearby", citizenOnly, listNearby(config.reports));
  router.get("/around", citizenOnly, listAround(config.reports));
  router.get("/mine", citizenOnly, listMine);
  router.get("/:id", citizenOrStaff, getIssue(config.reports));
  router.get("/:id/recording", requireRole("OFFICER", "ADMIN"), getRecording);
  router.get("/:id/photo", citizenOrStaff, getPhoto);
  router.get("/:id/thumbnail", citizenOrStaff, getThumbnail);
  router.post(
    "/:id/photo",
    citizenOnly,
    uploadPhoto(config.reports.maxPhotoBytes),
    sendNewPhoto(config.reports),
  );
  router.post("/:id/keep-photo", citizenOnly, sendKeepPhoto(config.reports));
  router.post("/:id/withdraw", citizenOnly, sendWithdraw(config.reports));
  router.post(
    "/:id/details",
    citizenOnly,
    uploadPhoto(config.reports.maxPhotoBytes),
    sendDetails(config.reports),
  );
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
      readFiles(req),
      receivedAt,
      config,
    );
    res
      .status(isNew ? 201 : 200)
      .json({ issue: await loadReport(issueId, config) });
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
    res.status(isNew ? 201 : 200).json({ issue: await loadReport(id, config) });
  };
}

function sendKeepPhoto(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const id = parseInput(idField, req.params.id);
    await keepPhoto(currentUser(req), id);
    res.json({ issue: await loadReport(id, config) });
  };
}

function sendWithdraw(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const id = parseInput(idField, req.params.id);
    const reason = parseInput(withdrawForm, req.body ?? {});
    await withdrawReport(currentUser(req), id, reason);
    res.json({ issue: await loadReport(id, config) });
  };
}

function sendDetails(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const receivedAt = new Date();
    const id = parseInput(idField, req.params.id);
    const isNew = await addDetails(
      currentUser(req),
      id,
      parseInput(detailForm, req.body ?? {}),
      req.file?.buffer,
      receivedAt,
      config,
    );
    res.status(isNew ? 201 : 200).json({ issue: await loadReport(id, config) });
  };
}

// Only the reporter reads about the check of the photo.
async function loadReport(issueId: number, config: ReportConfig) {
  const issue = await findExistingIssue(issueId);
  return {
    ...(await reporterView(issue)),
    ...(await photoCheckView(issue)),
    ...(await addedDetailsView(issue, config)),
    isSiteCheckPlanned: await withConnection(
      async (connection) =>
        (await findOpenCheckOf(connection, issueId)) !== undefined,
    ),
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

// For the phone to keep, so that it can look for the same problem without signal.
function listAround({ duplicateRadiusM }: ReportConfig): RequestHandler {
  return async (req, res) => {
    const { lat, lng } = parseInput(nearbyQuery, req.query);
    const from = { latitude: lat, longitude: lng };
    const places = await findOpenPlacesInBox(
      boxAround(from, AROUND_M),
      currentUser(req).id,
    );
    places.sort((a, b) => distanceM(from, a) - distanceM(from, b));
    res.json({
      issues: places.slice(0, MAX_AROUND),
      radiusM: duplicateRadiusM,
    });
  };
}

const listMine: RequestHandler = async (req, res) => {
  const issues = await findIssuesByReporter(currentUser(req).id);
  res.json({ issues: issues.map(ownReportView) });
};

function getIssue(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const user = currentUser(req);
    const issue = await findReadableIssue(req.params.id, user);
    res.json({
      issue: await (isStaff(user)
        ? staffView(issue, user, config.recurrence)
        : loadReport(issue.id, config)),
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

// Never kept by a browser or proxy, so that every playback is checked here.
const getRecording: RequestHandler = async (req, res) => {
  const recording = await readRecording(parseInput(idField, req.params.id));
  if (!recording) {
    throw new HttpError(404, "There is no recording anymore.");
  }
  sendUncached(res, recording.content, "audio/wav");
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
  const { issueId, isNew } = await saveSupport(
    parseInput(idField, req.params.id),
    currentUser(req),
  );
  const { supportCount } = await findExistingIssue(issueId);
  res.status(isNew ? 201 : 200).json({ issueId, supportCount });
};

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
