import { Router, type Request } from "express";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import { findIssue } from "../db/issues";
import { HttpError } from "../errors";
import { reasonField } from "../officer/reviewForms";
import { causeField } from "../trackRecord/causes";
import { idField, MAX_ID, pageQuery, parseInput } from "../validation";
import {
  askForReinspection,
  dismissDispute,
  recordOwnApproval,
  reopenIssue,
} from "./disputes";
import {
  decidedDisputeList,
  disputeView,
  findLastDispute,
  openDisputeList,
  type DisputeSettings,
} from "./disputeViews";

// The latest answer and finding that the Admin has seen.
const seenFields = {
  answerId: z
    .number("Say which answer you have seen last")
    .int()
    .positive()
    .max(MAX_ID),
  visitId: z
    .number("Say which finding you have seen last, or null")
    .int()
    .positive()
    .max(MAX_ID)
    .nullable(),
  reason: reasonField,
};
const reasonForm = z.strictObject(seenFields);
const reopenForm = z.strictObject({
  ...seenFields,
  decision: z.enum(
    ["SAME_CONTRACTOR", "NEW_ASSIGNMENT"],
    "Choose SAME_CONTRACTOR or NEW_ASSIGNMENT",
  ),
  cause: causeField,
  // The contractor reads this, and citizens read the other reason.
  causeReason: reasonField,
});

// The address has the id of the issue, and means its last dispute.
export function disputeRoutes(config: DisputeSettings): Router {
  const router = Router();
  router.get("/", async (_req, res) => {
    res.json({ disputes: await openDisputeList() });
  });
  router.get("/decided", async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    res.json({
      ...(await decidedDisputeList(page, pageSize)),
      page,
      pageSize,
    });
  });
  router.get("/:issueId", async (req, res) => {
    const dispute = await findLastDispute(readIssueId(req));
    if (dispute) {
      await recordOwnApproval(currentUser(req), dispute);
    }
    res.json(await loadDispute(req));
  });
  router.post("/:issueId/dismiss", async (req, res) => {
    const form = parseInput(reasonForm, req.body ?? {});
    await dismissDispute(currentUser(req), readIssueId(req), form);
    res.json(await loadDispute(req));
  });
  router.post("/:issueId/reopen", async (req, res) => {
    const form = parseInput(reopenForm, req.body ?? {});
    await reopenIssue(currentUser(req), readIssueId(req), form, config);
    res.json(await loadDispute(req));
  });
  router.post("/:issueId/reinspect", async (req, res) => {
    const form = parseInput(reasonForm, req.body ?? {});
    await askForReinspection(currentUser(req), readIssueId(req), form, config);
    res.json(await loadDispute(req));
  });
  return router;

  async function loadDispute(req: Request) {
    const id = readIssueId(req);
    const issue = await findIssue(id);
    if (!issue || !(await findLastDispute(id))) {
      throw new HttpError(404, "Not found");
    }
    return { issue: await disputeView(issue, currentUser(req), config) };
  }
}

function readIssueId(req: Request): number {
  return parseInput(idField, req.params.issueId);
}
