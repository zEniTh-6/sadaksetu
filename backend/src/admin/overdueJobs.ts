import { Router } from "express";
import type { Config } from "../config";
import { findAllOpenAssignments } from "../db/assignments";
import { findEscalations } from "../db/issueFlags";
import { findIssuesByIds } from "../db/issues";
import { withConnection } from "../db/pool";
import { findStaff } from "../db/users";
import { isStartedLate, readClock } from "../domain/deadlineClock";
import { issueSummary } from "../issues/views";
import { loadCalendar } from "../officer/assignments";

type Settings = Pick<Config, "deadlines" | "priority">;

export function overdueJobRoutes(config: Settings): Router {
  const router = Router();
  router.get("/", async (_req, res) => {
    res.json({ jobs: await overdueJobs(config) });
  });
  return router;
}

// The escalated jobs, earliest deadline first.
function overdueJobs(config: Settings) {
  return withConnection(async (connection) => {
    const escalations = await findEscalations(connection);
    const jobs = (await findAllOpenAssignments(connection)).filter(({ id }) =>
      escalations.has(id),
    );
    const issues = await findIssuesByIds(
      connection,
      jobs.map(({ issueId }) => issueId),
    );
    const officers = await findStaff(connection);
    const calendar = await loadCalendar(connection, config.deadlines);
    return jobs
      .map((job) => {
        const issue = issues.get(job.issueId)!;
        const clock = readClock(
          job.events,
          new Date(),
          issue.priority!,
          calendar,
        );
        return {
          ...issueSummary(issue),
          priorityName: config.priority.names[issue.priority!],
          contractor: job.contractor.companyName,
          officer: officers.get(job.assignedBy)!,
          ...clock,
          isStartedLate: isStartedLate(job.startedAt, job.events),
          startedAt: job.startedAt,
          escalatedAt: escalations.get(job.id)!,
        };
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.id - b.id);
  });
}
