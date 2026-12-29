import { Router, type RequestHandler, type Response } from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { AuthConfig, ReportConfig } from "../config";
import { insertAuditEntry } from "../db/auditLog";
import { readReportPhoto, readReportThumbnail } from "../db/issuePhotos";
import {
  findActiveIssuesInBox,
  findIssue,
  findIssuesByReporter,
  type Issue,
} from "../db/issues";
import { insertSupport, isAlreadySupported } from "../db/issueSupports";
import { withTransaction } from "../db/pool";
import type { User } from "../db/users";
import { boxAround, distanceM } from "../domain/geo";
import { isActive } from "../domain/issueStatus";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";
import { uploadPhoto } from "./photo";
import { nearbyQuery, reportForm } from "./reportForm";
import { submitReport } from "./reports";
import { issueSummary, nearbyView, reporterView, staffView } from "./views";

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
  router.get("/:id", citizenOrStaff, getIssue);
  router.get("/:id/photo", citizenOrStaff, getPhoto);
  router.get("/:id/thumbnail", citizenOrStaff, getThumbnail);
  router.post("/:id/support", citizenOnly, supportIssue);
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
    const issue = await reporterView(await findExistingIssue(issueId));
    res.status(isNew ? 201 : 200).json({ issue });
  };
}

function listNearby(config: ReportConfig): RequestHandler {
  return async (req, res) => {
    const { lat, lng } = parseInput(nearbyQuery, req.query);
    const from = { latitude: lat, longitude: lng };
    const radius = config.duplicateRadiusM;
    const inBox = await findActiveIssuesInBox(boxAround(from, radius));
    const issues = inBox
      .filter((issue) => distanceM(from, issue) <= radius)
      .sort((a, b) => distanceM(from, a) - distanceM(from, b))
      .map((issue) => nearbyView(issue, from));
    res.json({ issues });
  };
}

const listMine: RequestHandler = async (req, res) => {
  const issues = await findIssuesByReporter(currentUser(req).id);
  res.json({ issues: issues.map(issueSummary) });
};

const getIssue: RequestHandler = async (req, res) => {
  const user = currentUser(req);
  const issue = await findReadableIssue(req.params.id, user);
  res.json({
    issue: await (isStaff(user) ? staffView(issue) : reporterView(issue)),
  });
};

const getPhoto: RequestHandler = async (req, res) => {
  const issue = await findReadableIssue(req.params.id, currentUser(req));
  const photo = await readReportPhoto(issue.id);
  if (!photo) {
    throw new HttpError(404, "Not found");
  }
  sendImage(res, photo.content, photo.mimeType);
};

// Any citizen may see the thumbnail of an active issue, to answer "Is this the
// same problem?".
const getThumbnail: RequestHandler = async (req, res) => {
  const issue = await findExistingIssue(parseInput(idField, req.params.id));
  const thumbnail =
    isActive(issue) || canRead(currentUser(req), issue)
      ? await readReportThumbnail(issue.id)
      : undefined;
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
  if (!isActive(issue)) {
    throw new HttpError(404, "Not found");
  }
  const isNew = await saveSupport(issue.id, citizen);
  const { supportCount } = await findExistingIssue(issue.id);
  res.status(isNew ? 201 : 200).json({ supportCount });
};

async function saveSupport(issueId: number, citizen: User): Promise<boolean> {
  try {
    await withTransaction(async (connection) => {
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

function sendImage(res: Response, content: Buffer, mimeType: string): void {
  res.set({
    "Content-Type": mimeType,
    "Cache-Control": "private",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(content);
}
