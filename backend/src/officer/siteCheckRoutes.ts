import { Router, type Request } from "express";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import { HttpError } from "../errors";
import { uploadPhoto } from "../issues/photo";
import { idField, parseInput } from "../validation";
import { checkFindingForm, checkPhotoForm } from "./siteCheckForms";
import { addCheckPhoto, saveCheckFinding } from "./siteChecks";
import { siteCheckList, siteCheckView } from "./siteCheckViews";

// Looks at the place of a report before it is decided. Any Officer can do one.
export function siteCheckRoutes(
  config: Pick<
    Config,
    "verification" | "locationCheck" | "reports" | "alerts" | "deadlines"
  >,
): Router {
  const router = Router();
  router.get("/", async (req, res) => {
    res.json({ siteChecks: await siteCheckList(currentUser(req).id, config) });
  });
  router.get("/:id", async (req, res) => {
    res.json(await load(req));
  });
  router.post(
    "/:id/photos",
    uploadPhoto(config.reports.maxPhotoBytes),
    async (req, res) => {
      const receivedAt = new Date();
      const isNew = await addCheckPhoto(
        currentUser(req),
        readId(req),
        parseInput(checkPhotoForm, req.body ?? {}),
        req.file?.buffer,
        receivedAt,
        config,
      );
      res.status(isNew ? 201 : 200).json(await load(req));
    },
  );
  router.post("/:id/finding", async (req, res) => {
    const form = parseInput(checkFindingForm, req.body ?? {});
    await saveCheckFinding(currentUser(req), readId(req), form);
    res.json(await load(req));
  });
  return router;

  async function load(req: Request) {
    const view = await siteCheckView(currentUser(req).id, readId(req), config);
    if (!view) {
      throw new HttpError(404, "Not found");
    }
    return { siteCheck: view };
  }
}

function readId(req: Request): number {
  return parseInput(idField, req.params.id);
}
