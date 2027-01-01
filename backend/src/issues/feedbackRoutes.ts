import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { currentUser, requireRole } from "../auth/middleware";
import type { ReportConfig } from "../config";
import { HttpError } from "../errors";
import { idField, parseInput } from "../validation";
import { saveFeedback } from "./feedback";
import { feedbackForm } from "./feedbackForm";
import { feedbackView, readComparedPhoto } from "./feedbackViews";
import { uploadPhoto } from "./photo";
import { sendPublicImage } from "./sendImage";

const whichPhoto = z.enum(["before", "after"]);

// Only for the citizens who were asked when the issue was resolved.
export function feedbackRoutes({ maxPhotoBytes }: ReportConfig): Router {
  const router = Router({ mergeParams: true });
  router.use(requireRole("CITIZEN"));
  router.get("/", (req, res) => sendFeedback(req, res, 200));
  router.post("/", uploadPhoto(maxPhotoBytes), async (req, res) => {
    const receivedAt = new Date();
    const isNew = await saveFeedback(
      currentUser(req),
      readIssueId(req),
      parseInput(feedbackForm, req.body ?? {}),
      req.file?.buffer,
      receivedAt,
    );
    await sendFeedback(req, res, isNew ? 201 : 200);
  });
  router.get("/photos/:which", async (req, res) => {
    const which = whichPhoto.safeParse(req.params.which);
    const photo =
      which.success &&
      (await readComparedPhoto(readIssueId(req), currentUser(req), which.data));
    if (!photo) {
      throw new HttpError(404, "Not found");
    }
    sendPublicImage(res, photo.content, photo.mimeType);
  });
  return router;
}

async function sendFeedback(
  req: Request,
  res: Response,
  status: number,
): Promise<void> {
  const feedback = await feedbackView(readIssueId(req), currentUser(req));
  if (!feedback) {
    throw new HttpError(404, "Not found");
  }
  res.status(status).json({ feedback });
}

function readIssueId(req: Request): number {
  return parseInput(idField, (req.params as { id?: string }).id);
}
