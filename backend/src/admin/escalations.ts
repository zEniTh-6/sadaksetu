import { Router, type Request, type Response } from "express";
import type { Connection } from "oracledb";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import {
  findIssueAssignments,
  findOpenAssignment,
  type Assignment,
} from "../db/assignments";
import { findAuditRecords, insertAuditEntry } from "../db/auditLog";
import { findContractors } from "../db/contractors";
import { findWaitingSubmissions } from "../db/evidence";
import { findEscalations } from "../db/issueFlags";
import { findIssue, lockIssue, type Issue } from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withConnection, withTransaction } from "../db/pool";
import { findActiveOfficers, findStaff, type User } from "../db/users";
import { currentPause, isPastDeadline } from "../domain/deadlineClock";
import { dayInCity, type Day } from "../domain/workingDays";
import { HttpError } from "../errors";
import {
  currentDeadline,
  defaultDeadline,
  loadCalendar,
  moveDeadline,
  reassignIssue,
  type AdminCheck,
} from "../officer/assignments";
import { deadlineForm, reassignForm } from "../officer/assignmentForms";
import { reasonField } from "../officer/reviewForms";
import { idField, MAX_ID, parseInput } from "../validation";
import { auditView } from "./auditLog";
import { findOpenJobs, JOB_LISTS, jobView, type JobSettings } from "./openJobs";

type Settings = JobSettings & Pick<Config, "supervision">;

const HISTORY_ENTRIES = 200;

// What the page showed when the Admin decided.
const seen = z.strictObject({
  jobId: z.number().int().positive().max(MAX_ID),
  officerId: z.number().int().positive().max(MAX_ID),
  deadline: z.iso.date(),
  isPaused: z.boolean(),
});
type SeenJob = z.infer<typeof seen>;

const noteBody = z.strictObject({ seen, reason: reasonField });
const deadlineBody = deadlineForm.extend({ seen });
const reassignBody = reassignForm.extend({ seen });

export function escalationRoutes(config: Settings): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    const jobs = await withConnection((connection) =>
      findOpenJobs(connection, config),
    );
    res.json({
      overdue: jobs.filter(JOB_LISTS.OVERDUE),
      paused: jobs.filter(JOB_LISTS.OVERDUE_PAUSED),
    });
  });
  router.get("/:issueId", async (req, res) => {
    await sendEscalation(req, res, config);
  });
  router.post("/:issueId/request-action", async (req, res) => {
    const form = parseInput(noteBody, req.body);
    await requestAction(currentUser(req), issueIdOf(req), form);
    await sendEscalation(req, res, config);
  });
  router.post("/:issueId/interventions", async (req, res) => {
    const form = parseInput(noteBody, req.body);
    await recordIntervention(currentUser(req), issueIdOf(req), form);
    await sendEscalation(req, res, config);
  });
  router.post("/:issueId/deadline", async (req, res) => {
    requirePermission(config);
    const { deadline, reason, ...form } = parseInput(deadlineBody, req.body);
    await moveDeadline(
      currentUser(req),
      issueIdOf(req),
      deadline,
      reason,
      config.deadlines,
      (_issue, job) => {
        checkJob(job, form.seen);
        if (deadline <= currentDeadline(job)) {
          throw new HttpError(409, "The new deadline must be a later day.");
        }
      },
    );
    await sendEscalation(req, res, config);
  });
  router.post("/:issueId/reassign", async (req, res) => {
    requirePermission(config);
    const { seen: shown, ...job } = parseInput(reassignBody, req.body);
    const check: AdminCheck = (_issue, current) => checkJob(current, shown);
    await reassignIssue(
      currentUser(req),
      issueIdOf(req),
      job,
      config.deadlines,
      check,
    );
    await sendEscalation(req, res, config);
  });
  return router;
}

const issueIdOf = (req: Request) => parseInput(idField, req.params.issueId);

function requirePermission({ supervision }: Settings): void {
  if (!supervision.adminMayChangeJobs) {
    throw new HttpError(403, "Only an Officer may change this job.");
  }
}

// A paused job counts here too if its deadline passed before the pause.
function checkJob(job: Assignment, shown: SeenJob): void {
  const isSame =
    job.id === shown.jobId &&
    job.officerId === shown.officerId &&
    currentDeadline(job) === shown.deadline &&
    (currentPause(job.events) !== null) === shown.isPaused;
  if (!isSame) {
    throw new HttpError(
      409,
      "This job changed in the meantime. Load it again before you decide.",
    );
  }
  if (!isPastDeadline(job.events, new Date())) {
    throw new HttpError(409, "This job is not overdue.");
  }
}

async function lockLateJob(
  connection: Connection,
  issueId: number,
  shown: SeenJob,
): Promise<Assignment> {
  await lockIssue(connection, issueId);
  const job = await findOpenAssignment(connection, issueId);
  if (!job) {
    throw new HttpError(409, "This issue has no open job.");
  }
  checkJob(job, shown);
  return job;
}

interface Note {
  seen: SeenJob;
  reason: string;
}

async function requestAction(
  admin: User,
  issueId: number,
  { seen: shown, reason }: Note,
): Promise<void> {
  await withTransaction(async (connection) => {
    const job = await lockLateJob(connection, issueId, shown);
    if (!(await findActiveOfficers(connection)).includes(job.officerId)) {
      throw new HttpError(
        409,
        "The responsible Officer is no longer active. Hand over the job on the page of staff accounts first.",
      );
    }
    await insertAuditEntry(connection, {
      actor: admin,
      action: "ACTION_REQUESTED",
      entityType: "ASSIGNMENT",
      entityId: job.id,
      issueId,
      reason,
    });
    await insertNotification(connection, {
      userId: job.officerId,
      issueId,
      eventType: "ACTION_REQUESTED",
      message: reason,
    });
  });
}

async function recordIntervention(
  admin: User,
  issueId: number,
  { seen: shown, reason }: Note,
): Promise<void> {
  await withTransaction(async (connection) => {
    const job = await lockLateJob(connection, issueId, shown);
    await insertAuditEntry(connection, {
      actor: admin,
      action: "INTERVENTION_RECORDED",
      entityType: "ASSIGNMENT",
      entityId: job.id,
      issueId,
      reason,
    });
  });
}

async function sendEscalation(
  req: Request,
  res: Response,
  config: Settings,
): Promise<void> {
  const issue = await findIssue(issueIdOf(req));
  const view = issue && (await escalationView(issue, config));
  if (!view) {
    throw new HttpError(404, "Not found");
  }
  res.json({ issue: view });
}

// Undefined if nobody ever got the job. An old link still opens a job that is
// no longer late, without the actions.
function escalationView(issue: Issue, config: Settings) {
  return withConnection(async (connection) => {
    const jobs = await findIssueAssignments(connection, issue.id);
    const job = jobs.at(-1);
    if (!job) {
      return undefined;
    }
    const calendar = await loadCalendar(connection, config.deadlines);
    const staff = await findStaff(connection);
    const escalations = await findEscalations(connection);
    const waiting = (await findWaitingSubmissions(connection)).find(
      ({ assignmentId }) => assignmentId === job.id,
    );
    const history = await findAuditRecords(
      connection,
      { issueId: issue.id },
      0,
      HISTORY_ENTRIES,
    );
    const mayChangeJob = config.supervision.adminMayChangeJobs;
    return {
      ...jobView(job, issue, {
        officer: staff.get(job.officerId)!,
        escalatedAt: escalations.get(job.id) ?? null,
        waiting,
        calendar,
        names: config.priority.names,
      }),
      assignedBy: staff.get(job.assignedBy)!.fullName,
      assignedAt: job.assignedAt,
      instructions: job.instructions,
      isOpen: job.endedAt === null,
      clockEvents: job.events,
      history: history.map(auditView),
      change: mayChangeJob
        ? await changeOptions(job, () =>
            defaultDeadline(issue.priority!, config.deadlines, calendar),
          )
        : null,
    };
  });
}

async function changeOptions(job: Assignment, findDefault: () => { day: Day }) {
  const contractors = await findContractors();
  return {
    today: dayInCity(new Date()),
    defaultDeadline: findDefault().day,
    contractors: contractors
      .filter(({ id, isActive }) => isActive && id !== job.contractor.id)
      .map(({ id, companyName, openJobs }) => ({ id, companyName, openJobs })),
  };
}
