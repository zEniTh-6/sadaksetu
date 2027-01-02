import { Router, type Request, type Response } from "express";
import type { Connection } from "oracledb";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import {
  decideDetail,
  findAddedDetails,
  findDetailsToDecide,
  type AddedDetail,
  type DetailDecision,
} from "../db/addedDetails";
import { insertAuditEntry } from "../db/auditLog";
import { findInfoRequests } from "../db/infoRequests";
import {
  findClosedBy,
  findIssue,
  findIssuesByIds,
  lockIssue,
} from "../db/issues";
import { insertNotification } from "../db/notifications";
import { withConnection, withTransaction } from "../db/pool";
import { findStaff, type User } from "../db/users";
import { undoRejection } from "../domain/issueStatus";
import { HttpError } from "../errors";
import { issueSummary, staffView } from "../issues/views";
import { photoUrls } from "../officer/hiddenRepairs";
import { reasonField } from "../officer/reviewForms";
import { siteChecksOf } from "../officer/siteCheckViews";
import { idField, MAX_ID, parseInput } from "../validation";

const BASE = "/admin/repairs";

// The details that the Admin has seen.
const decisionForm = z.strictObject({
  detailId: z.number().int().positive().max(MAX_ID),
  reason: reasonField,
});

// Rejected reports whose reporter has added something.
export function rejectionRoutes(config: Pick<Config, "reports">): Router {
  const router = Router();
  router.get("/", async (_req, res) => {
    res.json({ rejections: await rejectionList() });
  });
  router.get("/:issueId", async (req, res) => {
    res.json(await load(req));
  });
  router.post("/:issueId/undo", decideAs("UNDONE"));
  router.post("/:issueId/keep", decideAs("KEPT"));
  return router;

  function decideAs(decision: DetailDecision) {
    return async (req: Request, res: Response) => {
      const form = parseInput(decisionForm, req.body ?? {});
      await decide(currentUser(req), readId(req), decision, form);
      res.json(await load(req));
    };
  }

  async function load(req: Request) {
    const view = await rejectionView(readId(req), currentUser(req), config);
    if (!view) {
      throw new HttpError(404, "Not found");
    }
    return { issue: view };
  }
}

const readId = (req: Request) => parseInput(idField, req.params.issueId);

function rejectionList() {
  return withConnection(async (connection) => {
    const details = await findDetailsToDecide(connection);
    const issues = await findIssuesByIds(
      connection,
      details.map(({ issueId }) => issueId),
    );
    return details.map(({ issueId, details: text, sentAt }) => ({
      ...issueSummary(issues.get(issueId)!),
      details: text,
      waitingSince: sentAt,
    }));
  });
}

const lastAfterRejection = (details: AddedDetail[]) =>
  details.filter(({ infoRequestId }) => infoRequestId === null).at(-1);

async function rejectionView(
  issueId: number,
  admin: User,
  { reports }: Pick<Config, "reports">,
) {
  const issue = await findIssue(issueId);
  if (!issue) {
    return undefined;
  }
  return withConnection(async (connection) => {
    const detail = lastAfterRejection(
      await findAddedDetails(connection, issueId),
    );
    if (!detail) {
      return undefined;
    }
    const closedBy = await findClosedBy(connection, issueId);
    const staff = await findStaff(connection);
    return {
      ...(await staffView(issue, admin, reports.recurrence)),
      rejectedBy: closedBy === null ? null : staff.get(closedBy)!.fullName,
      questions: (await findInfoRequests([issueId])).map(questionView),
      siteChecks: await siteChecksOf(connection, issue, BASE),
      detail: {
        id: detail.id,
        details: detail.details,
        sentAt: detail.sentAt,
        photo: photoOf(issueId, detail.photoId),
        decision: detail.decision,
        decisionReason: detail.decisionReason,
        decidedAt: detail.decidedAt,
      },
    };

    function questionView({
      id,
      question,
      askedAt,
      answer,
      answeredAt,
      photoId,
    }: Awaited<ReturnType<typeof findInfoRequests>>[number]) {
      return {
        id,
        question,
        createdAt: askedAt,
        answer,
        answeredAt,
        photo: photoOf(issueId, photoId),
      };
    }
  });
}

const photoOf = (issueId: number, photoId: number | null) =>
  photoId === null ? null : photoUrls(issueId, photoId, BASE);

async function decide(
  admin: User,
  issueId: number,
  decision: DetailDecision,
  { detailId, reason }: z.infer<typeof decisionForm>,
): Promise<void> {
  await withTransaction(async (connection) => {
    const issue = await lockIssue(connection, issueId);
    const detail =
      issue && lastAfterRejection(await findAddedDetails(connection, issueId));
    if (!detail || detail.id !== detailId) {
      throw new HttpError(404, "Not found");
    }
    if (detail.decision) {
      throw new HttpError(409, "An Admin has already decided about this.");
    }
    const officerId = await findClosedBy(connection, issueId);
    await decideDetail(connection, detailId, decision, admin.id, reason);
    if (decision === "UNDONE") {
      await undoRejection(connection, admin, issueId, reason);
    } else {
      await auditKept(connection, admin, issueId, detailId, reason);
    }
    const eventType =
      decision === "UNDONE" ? "REJECTION_UNDONE" : "REJECTION_KEPT";
    const readers = [issue.reporterId, officerId].filter((id) => id !== null);
    for (const userId of readers) {
      await insertNotification(connection, {
        userId,
        issueId,
        eventType,
        message: reason,
      });
    }
  });
}

function auditKept(
  connection: Connection,
  admin: User,
  issueId: number,
  detailId: number,
  reason: string,
): Promise<void> {
  return insertAuditEntry(connection, {
    actor: admin,
    action: "REJECTION_KEPT",
    entityType: "ISSUE",
    entityId: issueId,
    issueId,
    oldValue: "REJECTED",
    newValue: "REJECTED",
    reason,
    evidenceRefs: `detail:${detailId}`,
  });
}
