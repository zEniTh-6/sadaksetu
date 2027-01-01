import { Router } from "express";
import type { Connection } from "oracledb";
import { z } from "zod";
import type { Config } from "../config";
import { findContractors } from "../db/contractors";
import {
  countIssueList,
  findIssueList,
  ISSUE_LISTS,
  type Issue,
  type IssueList,
} from "../db/issues";
import { withConnection } from "../db/pool";
import { findStaff } from "../db/users";
import { issueSummary } from "../issues/views";
import { findWaitingRepairs } from "../officer/verificationViews";
import { idField, pageQuery, parseInput } from "../validation";
import { openDisputeList } from "./disputeViews";
import {
  findOpenJobs,
  JOB_LISTS,
  type JobList,
  type JobSettings,
  type OpenJob,
} from "./openJobs";

type Settings = JobSettings & Pick<Config, "verification">;

const STATUS_LISTS = [
  "REPORTED",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
] as const satisfies IssueList[];

const WAITING_LISTS = ["WAITING_VISIT", "WAITING_RECHECK"] as const;

const issueQuery = pageQuery.extend({
  list: z.enum([
    ...(Object.keys(ISSUE_LISTS) as IssueList[]),
    ...WAITING_LISTS,
  ]),
});

const jobQuery = z.strictObject({
  list: z.enum(Object.keys(JOB_LISTS) as JobList[]).default("OPEN"),
  officer: idField.optional(),
  contractor: idField.optional(),
});

export function overviewRoutes(config: Settings): Router {
  const router = Router();

  router.get("/overview", async (_req, res) => {
    res.json(await overview(config));
  });
  // Read-only lists behind the numbers.
  router.get("/issues", async (req, res) => {
    const { list, page, pageSize } = parseInput(issueQuery, req.query);
    const first = (page - 1) * pageSize;
    const names = config.priority.names;
    if (list === "WAITING_VISIT" || list === "WAITING_RECHECK") {
      const waiting = await findWaiting(list, config);
      res.json({
        issues: waiting.slice(first, first + pageSize),
        total: waiting.length,
        page,
        pageSize,
      });
      return;
    }
    const issues = await findIssueList(list, first, pageSize);
    res.json({
      issues: issues.map((issue) => ({
        ...issueSummary(issue),
        priorityName: issue.priority && names[issue.priority],
        since: since(issue),
      })),
      total: await countIssueList(list),
      page,
      pageSize,
    });
  });
  router.get("/jobs", async (req, res) => {
    const { list, officer, contractor } = parseInput(jobQuery, req.query);
    const jobs = await withConnection((connection) =>
      findOpenJobs(connection, config),
    );
    res.json({
      jobs: jobs.filter(
        (job) =>
          JOB_LISTS[list](job) &&
          (!officer || job.officer.id === officer) &&
          (!contractor || job.contractor.id === contractor),
      ),
    });
  });
  return router;
}

// The time of the last status, or of the closure.
function since({ closure, statusChangedAt }: Issue): Date {
  return closure?.closedAt ?? statusChangedAt;
}

async function overview(config: Settings) {
  const disputes = await openDisputeList();
  const visits = await findWaiting("WAITING_VISIT", config);
  const rechecks = await findWaiting("WAITING_RECHECK", config);
  const statuses = Object.fromEntries(
    await Promise.all(
      STATUS_LISTS.map(async (list) => [list, await countIssueList(list)]),
    ),
  ) as Record<(typeof STATUS_LISTS)[number], number>;
  const queues = {
    REPORTED: await queue("REPORTED"),
    TO_PRIORITISE: await queue("TO_PRIORITISE"),
    TO_ASSIGN: await queue("TO_ASSIGN"),
    WAITING_VISIT: { count: visits.length, oldest: visits[0]?.since ?? null },
    WAITING_RECHECK: {
      count: rechecks.length,
      oldest: rechecks[0]?.since ?? null,
    },
  };
  return withConnection(async (connection) => {
    const jobs = await findOpenJobs(connection, config);
    return {
      statuses,
      queues,
      decisions: await waitingDecisions(connection, config),
      disputes: {
        count: disputes.length,
        oldest: disputes[0]?.waitingSince ?? null,
      },
      jobs: countJobs(jobs),
      officers: await officerWork(connection, jobs),
      contractors: await contractorWork(jobs),
    };
  });
}

async function queue(list: IssueList) {
  const [oldest] = await findIssueList(list, 0, 1);
  return {
    count: await countIssueList(list),
    oldest: oldest ? since(oldest) : null,
  };
}

async function waitingDecisions(connection: Connection, config: Settings) {
  const waiting = (await findWaitingRepairs(connection, config))
    .filter(({ view }) => view.waitingFor === "DECISION")
    .map(({ view }) => view.waitingSince);
  waiting.sort((a, b) => a.getTime() - b.getTime());
  return { count: waiting.length, oldest: waiting[0] ?? null };
}

// The longest wait comes first.
async function findWaiting(
  list: (typeof WAITING_LISTS)[number],
  config: Settings,
) {
  if (list === "WAITING_RECHECK") {
    return (await openDisputeList())
      .filter(({ waitingFor }) => waitingFor === "VISIT")
      .map(({ waitingSince, ...issue }) => ({
        ...issue,
        priorityName: null,
        since: waitingSince!,
      }));
  }
  const repairs = await withConnection((connection) =>
    findWaitingRepairs(connection, config),
  );
  return repairs
    .filter(({ view }) => view.waitingFor === "VISIT")
    .map(({ view }) => ({ ...view, since: view.waitingSince }))
    .sort((a, b) => a.since.getTime() - b.since.getTime());
}

function countJobs(jobs: OpenJob[]) {
  return Object.fromEntries(
    Object.entries(JOB_LISTS).map(([list, belongs]) => [
      list,
      jobs.filter(belongs).length,
    ]),
  ) as Record<JobList, number>;
}

// Active Officers, and anyone else who is still responsible for a job.
async function officerWork(connection: Connection, jobs: OpenJob[]) {
  return [...(await findStaff(connection)).values()]
    .map(({ id, fullName, role, isActive }) => ({
      id,
      fullName,
      isActive: isActive && role === "OFFICER",
      jobs: countJobs(jobs.filter(({ officer }) => officer.id === id)),
    }))
    .filter(({ isActive, jobs: own }) => isActive || own.OPEN > 0);
}

async function contractorWork(jobs: OpenJob[]) {
  return (await findContractors())
    .filter(({ isActive, openJobs }) => isActive || openJobs > 0)
    .map(({ id, companyName, isActive }) => ({
      id,
      companyName,
      isActive,
      jobs: countJobs(jobs.filter(({ contractor }) => contractor.id === id)),
    }));
}
