import type { Connection } from "oracledb";
import {
  endAssignment,
  findOpenAssignment,
  startAssignment,
} from "../db/assignments";
import { insertAuditEntry } from "../db/auditLog";
import { findApprovedRepair } from "../db/evidence";
import {
  insertStatusChange,
  lockIssue,
  updateClosure,
  updateStatus,
  type Closure,
  type Issue,
} from "../db/issues";
import { insertNotification } from "../db/notifications";
import type { Role, User } from "../db/users";
import { HttpError } from "../errors";
import { clearEscalation } from "../issues/systemFlags";

export const ISSUE_STATUSES = [
  "REPORTED",
  "ACKNOWLEDGED",
  "IN_PROGRESS",
  "RESOLVED",
] as const;

export type IssueStatus = (typeof ISSUE_STATUSES)[number];

export const FIRST_STATUS: IssueStatus = "REPORTED";

type Actor = Pick<User, "id" | "role" | "contractorId">;

export interface RepairFacts {
  assignedContractorId: number | null;
  approvedRepair: { repairRound: number } | null;
}

export interface StatusRequest {
  actor: Actor;
  issue: Pick<Issue, "status" | "closure" | "repairRound">;
  to: IssueStatus;
  reason?: string;
  repair: RepairFacts;
}

interface Transition {
  from: IssueStatus;
  to: IssueStatus;
  role: Role;
  check?: (request: StatusRequest) => void;
}

const TRANSITIONS: Transition[] = [
  { from: "REPORTED", to: "ACKNOWLEDGED", role: "OFFICER" },
  {
    from: "ACKNOWLEDGED",
    to: "IN_PROGRESS",
    role: "CONTRACTOR",
    check: needsAssignment,
  },
  {
    from: "IN_PROGRESS",
    to: "RESOLVED",
    role: "ADMIN",
    check: needsApprovedRepair,
  },
  {
    from: "RESOLVED",
    to: "IN_PROGRESS",
    role: "ADMIN",
    check: needsReason,
  },
  {
    from: "RESOLVED",
    to: "ACKNOWLEDGED",
    role: "ADMIN",
    check: needsReason,
  },
];

const CLOSING: Record<Closure["type"], { role: Role; from: IssueStatus[] }> = {
  REJECTED: { role: "OFFICER", from: ["REPORTED", "ACKNOWLEDGED"] },
  DUPLICATE: { role: "OFFICER", from: ["REPORTED", "ACKNOWLEDGED"] },
  // By the citizen who sent it, until an Officer has accepted it.
  WITHDRAWN: { role: "CITIZEN", from: ["REPORTED"] },
};

// A closed issue keeps its status, so the closure counts too.
export function isActive(issue: Pick<Issue, "status" | "closure">): boolean {
  return issue.status !== "RESOLVED" && issue.closure === null;
}

export function checkStatusChange(request: StatusRequest): void {
  const { actor, issue, to } = request;
  const allowed = TRANSITIONS.filter(
    (transition) => transition.to === to && transition.role === actor.role,
  );
  if (allowed.length === 0) {
    throw new HttpError(403, `Your role may not set an issue to ${to}.`);
  }
  refuseClosed(issue);
  const transition = allowed.find(({ from }) => from === issue.status);
  if (!transition) {
    throw new HttpError(
      409,
      `An issue that is ${issue.status} cannot be set to ${to}.`,
    );
  }
  transition.check?.(request);
}

export function checkClosing(
  actor: Actor,
  issue: Pick<Issue, "status" | "closure">,
  type: Closure["type"],
  reason: string,
): void {
  const { role, from } = CLOSING[type];
  if (actor.role !== role) {
    throw new HttpError(403, `Your role may not close an issue as ${type}.`);
  }
  refuseClosed(issue);
  if (!from.includes(issue.status)) {
    throw new HttpError(
      409,
      `An issue that is ${issue.status} cannot be closed.`,
    );
  }
  requireReason(reason);
}

export async function changeStatus(
  connection: Connection,
  actor: User,
  issueId: number,
  to: IssueStatus,
  reason?: string,
): Promise<Issue> {
  const issue = await lockExistingIssue(connection, issueId);
  const assignment = await findOpenAssignment(connection, issueId);
  const repair = {
    assignedContractorId: assignment?.contractor.id ?? null,
    approvedRepair: await findApprovedRepair(connection, issueId),
  };
  checkStatusChange({ actor, issue, to, reason, repair });

  await updateStatus(connection, issue, to);
  if (assignment && actor.role === "CONTRACTOR") {
    await startAssignment(connection, assignment.id);
  }
  await insertStatusChange(connection, {
    issueId,
    from: issue.status,
    to,
    actor,
    reason,
  });
  await insertAuditEntry(connection, {
    actor,
    action: "STATUS_CHANGED",
    entityType: "ISSUE",
    entityId: issueId,
    issueId,
    oldValue: issue.status,
    newValue: to,
    reason,
  });
  return issue;
}

// Closing keeps the status, so it is not part of the status history.
export async function closeIssue(
  connection: Connection,
  actor: User,
  issueId: number,
  type: Closure["type"],
  reason: string,
  evidenceRefs?: string,
): Promise<Issue> {
  const issue = await lockExistingIssue(connection, issueId);
  checkClosing(actor, issue, type, reason);

  await updateClosure(connection, issueId, type, reason, actor.id);
  await insertAuditEntry(connection, {
    actor,
    action: "ISSUE_CLOSED",
    entityType: "ISSUE",
    entityId: issueId,
    issueId,
    oldValue: issue.status,
    newValue: type,
    reason,
    evidenceRefs,
  });
  await cancelJob(connection, actor, issueId, reason);
  return issue;
}

async function cancelJob(
  connection: Connection,
  actor: User,
  issueId: number,
  reason: string,
): Promise<void> {
  const job = await findOpenAssignment(connection, issueId);
  if (!job) {
    return;
  }
  await endAssignment(connection, job.id, reason);
  await clearEscalation(connection, job, "The job was cancelled");
  await insertAuditEntry(connection, {
    actor,
    action: "JOB_CANCELLED",
    entityType: "ASSIGNMENT",
    entityId: job.id,
    issueId,
    oldValue: job.contractor.companyName,
    reason,
  });
  await insertNotification(connection, {
    userId: job.contractor.userId,
    issueId,
    eventType: "JOB_CANCELLED",
    message: reason,
  });
}

async function lockExistingIssue(
  connection: Connection,
  issueId: number,
): Promise<Issue> {
  const issue = await lockIssue(connection, issueId);
  if (!issue) {
    throw new HttpError(404, "Not found");
  }
  return issue;
}

function refuseClosed(issue: Pick<Issue, "closure">): void {
  if (issue.closure) {
    throw new HttpError(
      409,
      `This issue is already closed as ${issue.closure.type}.`,
    );
  }
}

function needsAssignment({ actor, repair }: StatusRequest): void {
  if (
    actor.contractorId === null ||
    actor.contractorId !== repair.assignedContractorId
  ) {
    throw new HttpError(403, "This job is not assigned to you.");
  }
}

function needsApprovedRepair({ issue, repair }: StatusRequest): void {
  const approved = repair.approvedRepair;
  if (!approved || approved.repairRound !== issue.repairRound) {
    throw new HttpError(
      409,
      "This issue has no approved repair for the current round.",
    );
  }
}

function needsReason({ reason }: StatusRequest): void {
  requireReason(reason);
}

function requireReason(reason: string | undefined): void {
  if (!reason?.trim()) {
    throw new HttpError(400, "Give a reason.");
  }
}
