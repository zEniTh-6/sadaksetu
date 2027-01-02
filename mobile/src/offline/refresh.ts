import type { City, NearbyIssue, PlacesNearby } from "../api/issues";
import {
  findCity,
  findIssue,
  findMyIssues,
  findNearbyIssues,
  findPlacesNearby,
} from "../api/issues";
import { findMyJobs } from "../api/jobs";
import { findInbox } from "../api/notifications";
import { findRecheck, findRechecks } from "../api/rechecks";
import { findSiteCheck, findSiteChecks } from "../api/siteChecks";
import { findRepairs, findVisits } from "../api/visits";
import { distanceM } from "../lib/geo";
import { isOffline, loadOrSaved, readCopy, type Saved } from "../lib/savedCopy";
import { savePhotos } from "../lib/savedPhotos";
import type { Coordinates } from "../report/draft";
import { findKnownRoughPlace } from "../report/phoneLocation";
import { cityFile } from "../session/savedFiles";
import type { Role } from "../session/session";

const REPORTS_TO_SAVE = 10;

const saveJobs = async () => {
  const { data: jobs } = await loadOrSaved("jobs", findMyJobs);
  await savePhotos(jobs.map(({ photoUrl }) => photoUrl));
};

// With the photo of each report, so that the Officer finds the right pothole.
// What the contractor sent is only in the details once the Officer may see it.
async function saveVisits(): Promise<void> {
  const { data } = await loadOrSaved("daily-visits", loadVisits);
  const { visits, rechecks, siteChecks } = data;
  for (const { id } of visits) {
    await loadOrSaved(`visit-${id}`, () => findRepairs(String(id)));
  }
  for (const { reinspectionId: id } of rechecks) {
    await loadOrSaved(`recheck-${id}`, () => findRecheck(String(id)));
  }
  for (const { siteCheckId: id } of siteChecks) {
    await loadOrSaved(`site-check-${id}`, () => findSiteCheck(String(id)));
  }
  await savePhotos(
    [...visits, ...rechecks, ...siteChecks].flatMap(
      ({ photoUrl, thumbnailUrl }) => [photoUrl, thumbnailUrl],
    ),
  );
}

export async function loadVisits() {
  const [{ visits, route }, rechecks, siteChecks] = await Promise.all([
    findVisits(),
    findRechecks(),
    findSiteChecks(),
  ]);
  return { visits, route, rechecks, siteChecks };
}

async function saveReports(): Promise<void> {
  const { data: mine } = await loadOrSaved("mine", findMyIssues);
  for (const { id } of mine.slice(0, REPORTS_TO_SAVE)) {
    await loadOrSaved(`own-report-${id}`, () => findIssue(String(id)));
  }
  await loadOrSaved("inbox", () => findInbox("all", 1));
  await cityFile().write(JSON.stringify(await findCity()));
  const place = await findKnownRoughPlace();
  if (place) {
    await loadOrSaved("places", () => findPlacesNearby(place));
  }
}

const SAVES: Partial<Record<Role, () => Promise<void>>> = {
  CONTRACTOR: saveJobs,
  OFFICER: saveVisits,
  CITIZEN: saveReports,
};

const PAUSE_MS = 2 * 60_000;
let lastAt = 0;
let lastRole: Role | undefined;

// Gets ready for a time without signal.
export async function saveForLater(role: Role): Promise<void> {
  if (role === lastRole && Date.now() - lastAt < PAUSE_MS) {
    return;
  }
  lastAt = Date.now();
  lastRole = role;
  try {
    await SAVES[role]?.();
  } catch {
    // The copies from before stay. The next try comes with the next signal.
    lastAt = 0;
  }
}

export async function readCity(): Promise<City | undefined> {
  try {
    return JSON.parse(await cityFile().text()) as City;
  } catch {
    return undefined;
  }
}

// Without signal, from the saved list. It has no photos.
export async function findSameProblem(
  pin: Coordinates,
): Promise<Saved<NearbyIssue[]>> {
  try {
    return { data: await findNearbyIssues(pin), savedAt: null };
  } catch (error) {
    const saved = isOffline(error)
      ? await readCopy<PlacesNearby>("places")
      : undefined;
    if (!saved) {
      throw error;
    }
    return {
      data: nearestOf(saved.data, pin),
      savedAt: saved.savedAt,
    };
  }
}

export function nearestOf(
  { issues, radiusM }: PlacesNearby,
  pin: Coordinates,
): NearbyIssue[] {
  return issues
    .map((issue) => ({
      ...issue,
      distanceM: Math.round(distanceM(pin, issue)),
      photoUrl: null,
    }))
    .filter((issue) => issue.distanceM <= radiusM)
    .sort((one, other) => one.distanceM - other.distanceM);
}
