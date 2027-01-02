import type { Connection } from "oracledb";
import { findOpenAssignment } from "../db/assignments";
import { findRisks } from "../db/aiResults";
import { insertAuditEntry } from "../db/auditLog";
import { findIssuesWithOpenFlag } from "../db/issueFlags";
import { lockIssue, updatePriority, type Issue } from "../db/issues";
import { findSupportEvidence } from "../db/issueSupports";
import { insertNotification } from "../db/notifications";
import { withTransaction } from "../db/pool";
import { insertPriorityDecision } from "../db/priorityDecisions";
import type { User } from "../db/users";
import {
  suggestPriority,
  type Priority,
  type PriorityConfig,
  type PrioritySuggestion,
} from "../domain/priority";
import { findSensitivePlace } from "../domain/sensitivePlaces";
import { HttpError } from "../errors";

export async function findSuggestions(
  connection: Connection,
  issues: Issue[],
  config: PriorityConfig,
): Promise<Map<number, PrioritySuggestion>> {
  const ids = issues.map((issue) => issue.id);
  const support = await findSupportEvidence(
    connection,
    ids,
    config.newAccountDays,
  );
  const risks = await findRisks(connection, ids);
  const recurring = await findIssuesWithOpenFlag(connection, ids, "RECURRING");
  return new Map(
    issues.map((issue) => [
      issue.id,
      suggestPriority(
        {
          aiRisk: risks.get(issue.id) ?? null,
          support: support.get(issue.id)!,
          sensitivePlace: findSensitivePlace(issue, config.sensitiveRadiusM),
          isRecurring: recurring.has(issue.id),
        },
        config,
      ),
    ]),
  );
}

export interface PriorityChoice {
  priority: Priority;
  // What the Officer saw when choosing.
  suggestedPriority: Priority;
  reason?: string;
}

export async function setPriority(
  officer: User,
  issueId: number,
  { priority, suggestedPriority, reason }: PriorityChoice,
  config: PriorityConfig,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    if (!issue) {
      throw new HttpError(404, "Not found");
    }
    if (!needsPriority(issue)) {
      throw new HttpError(
        409,
        "Only an acknowledged issue can be given a priority.",
      );
    }
    const { names } = config;
    if (issue.priority === priority) {
      throw new HttpError(
        409,
        `This issue already has the priority ${names[priority]}.`,
      );
    }

    const suggestion = (await findSuggestions(connection, [issue], config)).get(
      issueId,
    )!;
    if (suggestion.priority !== suggestedPriority) {
      throw new HttpError(
        409,
        `The suggestion changed from ${names[suggestedPriority]} to ${names[suggestion.priority]}. Check it and save again.`,
        "SUGGESTION_CHANGED",
      );
    }
    if (!reason && priority !== suggestion.priority) {
      throw new HttpError(
        400,
        "Give a reason for a priority that differs from the suggestion.",
      );
    }
    if (!reason && issue.priority) {
      throw new HttpError(
        400,
        `This issue already has the priority ${names[issue.priority]}. Give a reason to change it.`,
      );
    }

    await updatePriority(connection, issueId, priority);
    const decisionId = await insertPriorityDecision(connection, {
      issueId,
      suggestion,
      priority,
      reason,
      decidedBy: officer.id,
    });
    await insertAuditEntry(connection, {
      actor: officer,
      action: issue.priority ? "PRIORITY_CHANGED" : "PRIORITY_SET",
      entityType: "PRIORITY_DECISION",
      entityId: decisionId,
      issueId,
      oldValue: issue.priority ?? undefined,
      newValue: priority,
      reason,
    });
    const job = await findOpenAssignment(connection, issueId);
    if (job) {
      await insertNotification(connection, {
        userId: job.contractor.userId,
        issueId,
        eventType: "JOB_PRIORITY_CHANGED",
        message: reason,
      });
    }
  });
}

export function needsPriority(issue: Issue): boolean {
  return issue.status === "ACKNOWLEDGED" && !issue.closure;
}
