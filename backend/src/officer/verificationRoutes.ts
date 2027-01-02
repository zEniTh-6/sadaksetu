import { Router } from "express";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import { findIssue } from "../db/issues";
import type { User } from "../db/users";
import { HttpError } from "../errors";
import { uploadPhoto } from "../issues/photo";
import { idField, parseInput } from "../validation";
import { addSitePhoto, saveFinding } from "./verification";
import { findingForm, sitePhotoForm } from "./verificationForms";
import { repairsView, visitList } from "./verificationViews";

export function verificationRoutes(
  config: Pick<
    Config,
    | "reports"
    | "priority"
    | "deadlines"
    | "locationCheck"
    | "verification"
    | "alerts"
    | "route"
  >,
): Router {
  const router = Router();

  router.get("/visits", async (req, res) => {
    res.json({
      visits: await visitList(currentUser(req).id, config),
      route: config.route,
    });
  });
  router.get("/issues/:id/repairs", async (req, res) => {
    const id = parseInput(idField, req.params.id);
    res.json(await loadRepairs(currentUser(req), id));
  });
  router.post(
    "/submissions/:id/photos",
    uploadPhoto(config.reports.maxPhotoBytes),
    async (req, res) => {
      const receivedAt = new Date();
      const { issueId, isNew } = await addSitePhoto(
        currentUser(req),
        parseInput(idField, req.params.id),
        parseInput(sitePhotoForm, req.body ?? {}),
        req.file?.buffer,
        receivedAt,
        config,
      );
      res
        .status(isNew ? 201 : 200)
        .json(await loadRepairs(currentUser(req), issueId));
    },
  );
  router.post("/submissions/:id/finding", async (req, res) => {
    const form = parseInput(findingForm, req.body ?? {});
    const id = parseInput(idField, req.params.id);
    const issueId = await saveFinding(currentUser(req), id, form, config);
    res.json(await loadRepairs(currentUser(req), issueId));
  });
  return router;

  async function loadRepairs(officer: User, issueId: number) {
    const issue = await findIssue(issueId);
    const view = issue && (await repairsView(issue, officer, config));
    if (!view) {
      throw new HttpError(404, "Not found");
    }
    return { issue: view };
  }
}
