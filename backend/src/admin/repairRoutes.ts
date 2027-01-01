import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import { readEvidencePhoto } from "../db/issuePhotos";
import { findIssue } from "../db/issues";
import { HttpError } from "../errors";
import { sendImage } from "../issues/sendImage";
import { reasonField } from "../officer/reviewForms";
import { decisionList, repairsView } from "../officer/verificationViews";
import { idField, parseInput } from "../validation";
import { approveRepair, askForVisit, rejectRepair } from "./repairDecisions";

export type RepairSettings = Pick<
  Config,
  "priority" | "deadlines" | "verification"
>;

// The finding that the Admin has seen.
const visitId = z.number("Say which finding you decide on").int().positive();
const approveForm = z.strictObject({
  visitId,
  reason: z
    .string()
    .trim()
    .max(1000, "Use at most 1000 characters")
    .transform((value) => value || undefined)
    .optional(),
});
const reasonForm = z.strictObject({ visitId, reason: reasonField });

// An Admin decides about a repair after an Officer has visited the place.
export function repairRoutes(config: RepairSettings): Router {
  const router = Router();

  router.get("/", async (_req, res) => {
    res.json({ repairs: await decisionList(config) });
  });
  router.get("/:issueId", async (req, res) => {
    res.json(await loadRepairs(req));
  });
  router.get("/:issueId/photos/:photoId", sendEvidence("photo"));
  router.get("/:issueId/photos/:photoId/thumbnail", sendEvidence("thumbnail"));
  router.post("/:issueId/approve", async (req, res) => {
    const form = parseInput(approveForm, req.body ?? {});
    await approveRepair(currentUser(req), readIssueId(req), form, config);
    res.json(await loadRepairs(req));
  });
  router.post("/:issueId/reject", async (req, res) => {
    const form = parseInput(reasonForm, req.body ?? {});
    await rejectRepair(currentUser(req), readIssueId(req), form, config);
    res.json(await loadRepairs(req));
  });
  router.post("/:issueId/ask-visit", async (req, res) => {
    const form = parseInput(reasonForm, req.body ?? {});
    await askForVisit(currentUser(req), readIssueId(req), form);
    res.json(await loadRepairs(req));
  });
  return router;

  async function loadRepairs(req: Request) {
    const issue = await findIssue(readIssueId(req));
    const view = issue && (await repairsView(issue, currentUser(req), config));
    if (!view) {
      throw new HttpError(404, "Not found");
    }
    return { issue: view };
  }
}

function readIssueId(req: Request): number {
  return parseInput(idField, req.params.issueId);
}

function sendEvidence(size: "photo" | "thumbnail"): RequestHandler {
  return async (req, res) => {
    const photoId = parseInput(idField, req.params.photoId);
    const image = await readEvidencePhoto(readIssueId(req), photoId, size);
    if (!image) {
      throw new HttpError(404, "Not found");
    }
    sendImage(res, image.content, image.mimeType);
  };
}
