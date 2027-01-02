import { Router, type Request } from "express";
import { currentUser } from "../auth/middleware";
import type { Config } from "../config";
import { HttpError } from "../errors";
import { uploadPhoto } from "../issues/photo";
import { idField, parseInput } from "../validation";
import {
  addReinspectionPhoto,
  reinspectionList,
  reinspectionView,
  saveReinspection,
  type ReinspectionSettings,
} from "./reinspections";
import { reinspectionForm, sitePhotoForm } from "./verificationForms";

// Visits that an Admin asked for because of a dispute.
export function reinspectionRoutes(
  config: ReinspectionSettings &
    Pick<Config, "alerts" | "deadlines" | "priority">,
): Router {
  const router = Router();
  router.get("/", async (req, res) => {
    res.json({
      reinspections: await reinspectionList(currentUser(req), config),
    });
  });
  router.get("/:id", async (req, res) => {
    res.json(await load(req));
  });
  router.post(
    "/:id/photos",
    uploadPhoto(config.reports.maxPhotoBytes),
    async (req, res) => {
      const receivedAt = new Date();
      const isNew = await addReinspectionPhoto(
        currentUser(req),
        readId(req),
        parseInput(sitePhotoForm, req.body ?? {}),
        req.file?.buffer,
        receivedAt,
        config,
      );
      res.status(isNew ? 201 : 200).json(await load(req));
    },
  );
  router.post("/:id/finding", async (req, res) => {
    const form = parseInput(reinspectionForm, req.body ?? {});
    await saveReinspection(currentUser(req), readId(req), form, config);
    res.json(await load(req));
  });
  return router;

  async function load(req: Request) {
    const view = await reinspectionView(currentUser(req), readId(req), config);
    if (!view) {
      throw new HttpError(404, "Not found");
    }
    return { reinspection: view };
  }
}

function readId(req: Request): number {
  return parseInput(idField, req.params.id);
}
