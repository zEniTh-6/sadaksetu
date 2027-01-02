import {
  Router,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { Config } from "../config";
import { findContractorJobs, type Assignment } from "../db/assignments";
import {
  readEvidencePhoto,
  readReportPhoto,
  readReportThumbnail,
} from "../db/issuePhotos";
import { withConnection } from "../db/pool";
import { HttpError } from "../errors";
import { uploadPhoto, uploadPhotos } from "../issues/photo";
import { sendImage } from "../issues/sendImage";
import { loadCalendar } from "../officer/assignments";
import { trackRecordView } from "../trackRecord/views";
import { idField, parseInput } from "../validation";
import { progressForm, startForm, submissionForm } from "./forms";
import { addProgress, startWork, submitRepair } from "./jobs";
import { jobView } from "./views";

// The open jobs of the contractor's own company. Another company's job, or one
// that was reassigned, gives 404.
export function contractorRoutes(
  config: Pick<
    Config,
    | "auth"
    | "reports"
    | "deadlines"
    | "priority"
    | "locationCheck"
    | "contractor"
    | "trackRecord"
  >,
): Router {
  const router = Router();
  const { maxPhotoBytes, phoneTime } = config.reports;
  const checks = { locationCheck: config.locationCheck, phoneTime };

  router.use(requireAuth(config.auth), requireRole("CONTRACTOR"));
  router.get("/jobs", async (req, res) => {
    const jobs = await loadJobs(req);
    jobs.sort(
      (a, b) =>
        a.deadline.localeCompare(b.deadline) ||
        a.assignedAt.getTime() - b.assignedAt.getTime(),
    );
    res.json({ jobs, maxRepairPhotos: config.contractor.maxRepairPhotos });
  });
  // Only ever the own one, so there is no id to change.
  router.get("/record", async (req, res) => {
    const { contractorId } = currentUser(req);
    res.json({
      record: await trackRecordView(contractorId!, config, "CONTRACTOR"),
    });
  });
  router.get("/jobs/:issueId", sendJob);
  router.get("/jobs/:issueId/photo", async (req, res) => {
    const { issueId } = await findOwnJob(req);
    send(res, await readReportPhoto(issueId));
  });
  router.get("/jobs/:issueId/thumbnail", async (req, res) => {
    const { issueId } = await findOwnJob(req);
    const content = await readReportThumbnail(issueId);
    send(res, content && { content, mimeType: "image/jpeg" });
  });
  router.get("/jobs/:issueId/photos/:photoId", sendEvidence("photo"));
  router.get(
    "/jobs/:issueId/photos/:photoId/thumbnail",
    sendEvidence("thumbnail"),
  );
  router.post("/jobs/:issueId/start", async (req, res) => {
    const receivedAt = new Date();
    await startWork(
      currentUser(req),
      readIssueId(req),
      parseInput(startForm, req.body ?? {}),
      receivedAt,
      config.reports.phoneTime,
    );
    await sendJob(req, res);
  });
  router.post(
    "/jobs/:issueId/progress",
    uploadPhoto(maxPhotoBytes),
    async (req, res) => {
      const receivedAt = new Date();
      const isNew = await addProgress(
        currentUser(req),
        readIssueId(req),
        parseInput(progressForm, req.body ?? {}),
        req.file?.buffer,
        receivedAt,
        checks,
      );
      await sendSavedJob(req, res, isNew ? 201 : 200);
    },
  );
  router.post(
    "/jobs/:issueId/submissions",
    uploadPhotos(maxPhotoBytes, config.contractor.maxRepairPhotos),
    async (req, res) => {
      const receivedAt = new Date();
      const files = (req.files ?? []) as Express.Multer.File[];
      const isNew = await submitRepair(
        currentUser(req),
        readIssueId(req),
        parseInput(submissionForm, req.body ?? {}),
        files.map((file) => file.buffer),
        receivedAt,
        checks,
        config.reports.aiJobAttempts,
      );
      await sendSavedJob(req, res, isNew ? 201 : 200);
    },
  );
  return router;

  function loadJobs(req: Request, issueId?: number) {
    const { contractorId } = currentUser(req);
    return withConnection(async (connection) => {
      const calendar = await loadCalendar(connection, config.deadlines);
      const jobs = await findContractorJobs(connection, contractorId!);
      const views = [];
      for (const job of jobs) {
        if (issueId === undefined || job.issueId === issueId) {
          views.push(
            await jobView(connection, job, config.priority.names, calendar),
          );
        }
      }
      return views;
    });
  }

  async function sendJob(req: Request, res: Response) {
    const [job] = await loadJobs(req, readIssueId(req));
    if (!job) {
      throw new HttpError(404, "Not found");
    }
    res.json({ job, maxRepairPhotos: config.contractor.maxRepairPhotos });
  }

  // The job can have ended since a repeated request was saved.
  async function sendSavedJob(req: Request, res: Response, status: number) {
    const [job] = await loadJobs(req, readIssueId(req));
    res.status(status).json({
      job: job ?? null,
      maxRepairPhotos: config.contractor.maxRepairPhotos,
    });
  }
}

function readIssueId(req: Request): number {
  return parseInput(idField, req.params.issueId);
}

async function findOwnJob(req: Request): Promise<Assignment> {
  const { contractorId } = currentUser(req);
  const issueId = readIssueId(req);
  const jobs = await withConnection((connection) =>
    findContractorJobs(connection, contractorId!),
  );
  const job = jobs.find((open) => open.issueId === issueId);
  if (!job) {
    throw new HttpError(404, "Not found");
  }
  return job;
}

function sendEvidence(size: "photo" | "thumbnail"): RequestHandler {
  return async (req, res) => {
    const job = await findOwnJob(req);
    const photoId = parseInput(idField, req.params.photoId);
    send(res, await readEvidencePhoto(job.issueId, photoId, size, job.id));
  };
}

function send(
  res: Response,
  image: { content: Buffer; mimeType: string } | undefined,
): void {
  if (!image) {
    throw new HttpError(404, "Not found");
  }
  sendImage(res, image.content, image.mimeType);
}
