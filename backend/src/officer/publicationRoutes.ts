import { Router } from "express";
import { currentUser } from "../auth/middleware";
import { findRepairsToPublish } from "../db/issues";
import { findVisiblePhotos, type VisiblePhoto } from "../db/publicPhotos";
import { issueReference, issueSummary } from "../issues/views";
import { idField, pageQuery, parseInput } from "../validation";
import { publishPhoto, unpublishPhoto } from "./publication";
import { clockForm } from "./assignmentForms";
import { photoUrls } from "./hiddenRepairs";

export function publicationRoutes(): Router {
  const router = Router();
  router.get("/repairs-to-publish", async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    const { issues, total } = await findRepairsToPublish(
      (page - 1) * pageSize,
      pageSize,
    );
    res.json({ issues: issues.map(issueSummary), page, pageSize, total });
  });
  router.get("/public-photos", async (req, res) => {
    const { page, pageSize } = parseInput(pageQuery, req.query);
    const { photos, total } = await findVisiblePhotos(
      (page - 1) * pageSize,
      pageSize,
    );
    res.json({ photos: photos.map(visiblePhotoView), page, pageSize, total });
  });
  router.post("/issues/:id/photos/:photoId/publish", async (req, res) => {
    const id = parseInput(idField, req.params.id);
    const photoId = parseInput(idField, req.params.photoId);
    await publishPhoto(currentUser(req), id, photoId);
    res.json({ photo: { id: photoId, isPublic: true } });
  });
  router.post("/issues/:id/photos/:photoId/unpublish", async (req, res) => {
    const { reason } = parseInput(clockForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const photoId = parseInput(idField, req.params.photoId);
    await unpublishPhoto(currentUser(req), id, photoId, reason);
    res.json({ photo: { id: photoId, isPublic: false } });
  });
  return router;
}

function visiblePhotoView({ id, issueId, kind, description }: VisiblePhoto) {
  return {
    id,
    issueId,
    reference: issueReference(issueId),
    kind,
    description: description ?? "Voice message",
    thumbnailUrl:
      kind === "REPORT"
        ? `/issues/${issueId}/thumbnail`
        : photoUrls(issueId, id).thumbnailUrl,
  };
}
