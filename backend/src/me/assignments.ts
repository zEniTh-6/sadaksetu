import { Router, type Request } from "express";
import { currentUser, requireRole } from "../auth/middleware";
import type { DeadlineConfig } from "../config";
import { findContractorJobs, type Assignment } from "../db/assignments";
import { readReportPhoto } from "../db/issuePhotos";
import { findIssue } from "../db/issues";
import { withConnection } from "../db/pool";
import { readClock } from "../domain/deadlineClock";
import type { WorkCalendar } from "../domain/workingDays";
import { HttpError } from "../errors";
import { sendImage } from "../issues/sendImage";
import { issueReference } from "../issues/views";
import { loadCalendar } from "../officer/assignments";
import { idField, parseInput } from "../validation";

// The open jobs of the contractor's own company. Another company's job, or one
// that was reassigned, gives 404.
export function contractorJobRoutes(config: DeadlineConfig): Router {
  const router = Router();
  router.use(requireRole("CONTRACTOR"));

  router.get("/", async (req, res) => {
    const { jobs, calendar } = await loadJobs(req, config);
    res.json({
      assignments: await Promise.all(jobs.map((job) => jobView(job, calendar))),
    });
  });
  router.get("/:id", async (req, res) => {
    const { job, calendar } = await loadJob(req, config);
    res.json({ assignment: await jobView(job, calendar) });
  });
  router.get("/:id/photo", async (req, res) => {
    const { job } = await loadJob(req, config);
    const photo = await readReportPhoto(job.issueId);
    if (!photo) {
      throw new HttpError(404, "Not found");
    }
    sendImage(res, photo.content, photo.mimeType);
  });
  return router;
}

function loadJobs(req: Request, config: DeadlineConfig) {
  const { contractorId } = currentUser(req);
  return withConnection(async (connection) => ({
    jobs: await findContractorJobs(connection, contractorId!),
    calendar: await loadCalendar(connection, config),
  }));
}

async function loadJob(req: Request, config: DeadlineConfig) {
  const id = parseInput(idField, req.params.id);
  const { jobs, calendar } = await loadJobs(req, config);
  const job = jobs.find((open) => open.id === id);
  if (!job) {
    throw new HttpError(404, "Not found");
  }
  return { job, calendar };
}

// Nothing about the citizens who reported or support the issue.
async function jobView(job: Assignment, calendar: WorkCalendar) {
  const issue = (await findIssue(job.issueId))!;
  return {
    id: job.id,
    issueId: issue.id,
    reference: issueReference(issue.id),
    status: issue.status,
    priority: issue.priority,
    description: issue.description,
    latitude: issue.latitude,
    longitude: issue.longitude,
    photoUrl: `/me/assignments/${job.id}/photo`,
    instructions: job.instructions,
    assignedAt: job.assignedAt,
    startedAt: job.startedAt,
    ...readClock(job.events, new Date(), issue.priority!, calendar),
    events: job.events,
  };
}
