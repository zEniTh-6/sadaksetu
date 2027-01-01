import { Router, type RequestHandler } from "express";
import { z } from "zod";
import { currentUser, requireAuth, requireRole } from "../auth/middleware";
import type { Config } from "../config";
import {
  findFixedIssues,
  findIssue,
  findIssuesByIds,
  findOpenPublicIssues,
  findOpenPublicPlaces,
  findPins,
  type Issue,
} from "../db/issues";
import { withConnection } from "../db/pool";
import { readPublicPhoto } from "../db/publicPhotos";
import { distanceM, type Location } from "../domain/geo";
import { HttpError } from "../errors";
import { latitude, longitude, optional, required } from "../issues/reportForm";
import { sendPublicImage } from "../issues/sendImage";
import { readWard } from "../me/routes";
import { idField, pageQuery, parseInput } from "../validation";
import { feedCards } from "./views";

// Issues in the same band count as equally near, and the newest comes first.
const DISTANCE_BAND_M = 100;
export const MAX_PINS = 200;

const place = { lat: optional(latitude), lng: optional(longitude) };
const isWholePlace = (form: { lat?: number; lng?: number }) =>
  (form.lat === undefined) === (form.lng === undefined);
const WHOLE_PLACE = "Send lat and lng together";

const feedQuery = pageQuery
  .extend({
    tab: z.enum(["near", "ward", "fixed"]),
    pageSize: z.coerce.number().int().min(1).max(50).default(20),
    ...place,
  })
  .refine(isWholePlace, WHOLE_PLACE);
const cardQuery = z.object(place).refine(isWholePlace, WHOLE_PLACE);
const mapQuery = z.object({
  show: z.enum(["active", "fixed", "mine"]).default("active"),
  minLat: required(latitude),
  minLng: required(longitude),
  maxLat: required(latitude),
  maxLng: required(longitude),
});

export function feedRoutes({
  auth,
  feed,
}: Pick<Config, "auth" | "feed">): Router {
  const router = Router();
  router.use(requireAuth(auth), requireRole("CITIZEN"));
  router.get("/", getFeed(feed.fixedRecentlyDays));
  router.get("/map", getMap(feed.fixedRecentlyDays));
  router.get("/issues/:id", getCard);
  router.get("/issues/:id/photos/:photoId", getPhoto);
  return router;
}

function getFeed(fixedDays: number): RequestHandler {
  return async (req, res) => {
    const { tab, page, pageSize, lat, lng } = parseInput(feedQuery, req.query);
    const citizen = currentUser(req);
    const from = toPlace(lat, lng);
    const offset = (page - 1) * pageSize;
    const ward = tab === "ward" ? await readWard(citizen.id) : undefined;

    let found: { issues: Issue[]; total: number };
    if (tab === "fixed") {
      found = await findFixedIssues(fixedDays, offset, pageSize);
    } else if (ward && ward.wardNumber === null) {
      found = { issues: [], total: 0 };
    } else if (tab === "near" && from) {
      found = await findNearest(from, offset, pageSize);
    } else {
      found = await findOpenPublicIssues(
        ward?.wardNumber ?? null,
        offset,
        pageSize,
      );
    }
    res.json({
      issues: await feedCards(found.issues, citizen.id, from),
      page,
      pageSize,
      total: found.total,
      ...(ward && { ward }),
    });
  };
}

async function findNearest(from: Location, offset: number, limit: number) {
  const places = (await findOpenPublicPlaces()).map((issue) => ({
    ...issue,
    band: Math.floor(distanceM(from, issue) / DISTANCE_BAND_M),
  }));
  places.sort(
    (a, b) =>
      a.band - b.band ||
      b.createdAt.getTime() - a.createdAt.getTime() ||
      b.id - a.id,
  );
  const ids = places.slice(offset, offset + limit).map(({ id }) => id);
  const issues = await withConnection((connection) =>
    findIssuesByIds(connection, ids),
  );
  return {
    issues: ids.flatMap((id) => issues.get(id) ?? []),
    total: places.length,
  };
}

function getMap(fixedDays: number): RequestHandler {
  return async (req, res) => {
    const { show, minLat, minLng, maxLat, maxLng } = parseInput(
      mapQuery,
      req.query,
    );
    const pins = await findPins(
      show,
      {
        minLatitude: minLat,
        minLongitude: minLng,
        maxLatitude: maxLat,
        maxLongitude: maxLng,
      },
      currentUser(req).id,
      fixedDays,
      MAX_PINS + 1,
    );
    res.json({
      pins: pins.slice(0, MAX_PINS),
      hasMore: pins.length > MAX_PINS,
    });
  };
}

const getCard: RequestHandler = async (req, res) => {
  const { lat, lng } = parseInput(cardQuery, req.query);
  const citizen = currentUser(req);
  const issue = await findIssue(parseInput(idField, req.params.id));
  const isVisible =
    issue &&
    !issue.closure &&
    (issue.status !== "REPORTED" || issue.reporterId === citizen.id);
  if (!isVisible) {
    throw new HttpError(404, "Not found");
  }
  const [card] = await feedCards([issue], citizen.id, toPlace(lat, lng));
  res.json({ issue: card });
};

const getPhoto: RequestHandler = async (req, res) => {
  const photo = await readPublicPhoto(
    parseInput(idField, req.params.id),
    parseInput(idField, req.params.photoId),
  );
  if (!photo) {
    throw new HttpError(404, "Not found");
  }
  sendPublicImage(res, photo);
};

function toPlace(lat?: number, lng?: number): Location | undefined {
  return lat === undefined || lng === undefined
    ? undefined
    : { latitude: lat, longitude: lng };
}
