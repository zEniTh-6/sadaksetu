import type { Priority } from "@sadaksetu/tokens";
import type { RecheckToMake } from "../api/rechecks";
import type { SiteCheckToMake } from "../api/siteChecks";
import type { VisitToMake } from "../api/visits";
import { dayInCity } from "../lib/dates";
import { distanceM } from "../lib/geo";
import { isWaiting, type QueuedItem } from "../offline/actions";
import type { Coordinates } from "../report/draft";
import { isToVisit } from "./visit";

// Dangerous visits come first, then those that only wait too long.
export type Level = "DANGER" | "LATE" | "NORMAL";
const LEVELS: Level[] = ["DANGER", "LATE", "NORMAL"];

export type StopKind = "REPAIR" | "REPORT" | "DISPUTE";

export interface Stop extends Coordinates {
  // Another submission or another request is another visit.
  key: string;
  kind: StopKind;
  path: `/visits/${number}` | `/site-checks/${number}` | `/rechecks/${number}`;
  reference: string;
  description: string;
  thumbnailUrl: string;
  level: Level;
  // Null for a report, which has no priority before it is accepted.
  priority: Priority | null;
  priorityName: string | null;
  deadline: string | null;
  waitingSince: string;
  // Why it is visited, if somebody wrote it.
  reason: string | null;
  isHighRisk: boolean;
  isWaitingLong: boolean;
  // By this Officer, who has a site photo and no finding yet.
  isStarted: boolean;
  otherStartedAt: string | null;
}

export interface VisitLists {
  visits: VisitToMake[];
  rechecks: RecheckToMake[];
  siteChecks: SiteCheckToMake[];
}

function levelOf(isDangerous: boolean, isWaitingLong: boolean): Level {
  if (isDangerous) {
    return "DANGER";
  }
  return isWaitingLong ? "LATE" : "NORMAL";
}

// The place is always the one of the report. Where the contractor took photos
// stays hidden until the Officer has a site photo.
export function readStops(lists: VisitLists, now = new Date()): Stop[] {
  const today = dayInCity(now);
  const common = (
    issue: VisitToMake | RecheckToMake | SiteCheckToMake,
    isDangerous: boolean,
  ) => ({
    reference: issue.reference,
    description: issue.description,
    thumbnailUrl: issue.thumbnailUrl,
    latitude: issue.latitude,
    longitude: issue.longitude,
    level: levelOf(isDangerous, issue.isWaitingLong),
    isWaitingLong: issue.isWaitingLong,
    // A saved list can be from yesterday.
    otherStartedAt:
      issue.otherStartedAt &&
      dayInCity(new Date(issue.otherStartedAt)) === today
        ? issue.otherStartedAt
        : null,
  });
  return [
    ...lists.visits.filter(isToVisit).map((visit) => ({
      ...common(visit, visit.priority === "HIGH"),
      key: `REPAIR-${visit.submissionId}-${visit.revisitId ?? 0}`,
      kind: "REPAIR" as const,
      path: `/visits/${visit.id}` as const,
      priority: visit.priority,
      priorityName: visit.priorityName,
      deadline: visit.deadline,
      waitingSince: visit.waitingSince,
      reason: visit.revisitReason,
      isHighRisk: false,
      isStarted: visit.ownVisit === "STARTED",
    })),
    ...lists.siteChecks.map((check) => ({
      ...common(check, check.isHighRisk),
      key: `REPORT-${check.siteCheckId}`,
      kind: "REPORT" as const,
      path: `/site-checks/${check.siteCheckId}` as const,
      priority: null,
      priorityName: null,
      deadline: null,
      waitingSince: check.requestedAt,
      reason: check.reason,
      isHighRisk: check.isHighRisk,
      isStarted: check.hasOwnVisit,
    })),
    ...lists.rechecks.map((recheck) => ({
      ...common(recheck, recheck.priority === "HIGH"),
      key: `DISPUTE-${recheck.reinspectionId}`,
      kind: "DISPUTE" as const,
      path: `/rechecks/${recheck.reinspectionId}` as const,
      priority: recheck.priority,
      priorityName: recheck.priorityName,
      deadline: null,
      waitingSince: recheck.waitingSince,
      reason: recheck.reason,
      isHighRisk: false,
      isStarted: recheck.hasOwnVisit,
    })),
  ];
}

function isAbout({ key }: Stop, { action }: QueuedItem): boolean {
  switch (action.type) {
    case "SITE_PHOTO":
    case "FINDING":
      return key === `REPAIR-${action.submissionId}-${action.revisitId ?? 0}`;
    case "CHECK_PHOTO":
    case "CHECK_FINDING":
      return key === `REPORT-${action.siteCheckId}`;
    case "RECHECK_PHOTO":
    case "RECHECK_FINDING":
      return key === `DISPUTE-${action.reinspectionId}`;
    default:
      return false;
  }
}

// Without signal, the lists do not know yet what the Officer has done.
export function withQueuedWork(
  stops: Stop[],
  items: QueuedItem[],
): { open: Stop[]; finished: Stop[] } {
  const open: Stop[] = [];
  const finished: Stop[] = [];
  for (const stop of stops) {
    const own = items.filter((item) => isWaiting(item) && isAbout(stop, item));
    if (own.some(({ action }) => "finding" in action)) {
      finished.push(stop);
    } else {
      open.push(own.length > 0 ? { ...stop, isStarted: true } : stop);
    }
  }
  return { open, finished };
}

// A report without a priority comes after the normal ones.
const RANKS: Record<Priority, number> = { HIGH: 0, NORMAL: 1, LOW: 3 };
const rankOf = ({ priority, isHighRisk }: Stop) =>
  isHighRisk ? 0 : priority ? RANKS[priority] : 2;

function byPriority(a: Stop, b: Stop): number {
  return (
    rankOf(a) - rankOf(b) ||
    (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999") ||
    a.waitingSince.localeCompare(b.waitingSince) ||
    a.key.localeCompare(b.key)
  );
}

// Always the nearest to the one before, in a straight line.
function byDistance(stops: Stop[], from: Coordinates): Stop[] {
  const left = [...stops].sort(byPriority);
  const ordered: Stop[] = [];
  let place = from;
  while (left.length > 0) {
    let nearest = 0;
    left.forEach((stop, index) => {
      if (distanceM(place, stop) < distanceM(place, left[nearest])) {
        nearest = index;
      }
    });
    const [next] = left.splice(nearest, 1);
    ordered.push(next);
    place = next;
  }
  return ordered;
}

// What was started comes first, and then one level after the other. Without a
// place of the phone, each level is ordered by priority and deadline.
export function suggestOrder(stops: Stop[], from?: Coordinates): Stop[] {
  const groups = [
    stops.filter(({ isStarted }) => isStarted),
    ...LEVELS.map((level) =>
      stops.filter((stop) => !stop.isStarted && stop.level === level),
    ),
  ];
  const ordered: Stop[] = [];
  for (const group of groups) {
    ordered.push(
      ...(from
        ? byDistance(group, ordered.at(-1) ?? from)
        : [...group].sort(byPriority)),
    );
  }
  return ordered;
}

// Kept on the phone for one day. It has no place of the Officer.
export interface RoutePlan {
  day: string;
  order: string[];
  skipped: string[];
  orderedAt: string;
  isByDistance: boolean;
  // Moved or skipped by the Officer.
  isChanged: boolean;
}

export function createPlan(
  stops: Stop[],
  from: Coordinates | undefined,
  now = new Date(),
  skipped: string[] = [],
): RoutePlan {
  return {
    day: dayInCity(now),
    order: suggestOrder(
      stops.filter(({ key }) => !skipped.includes(key)),
      from,
    ).map(({ key }) => key),
    skipped,
    orderedAt: now.toISOString(),
    isByDistance: from !== undefined,
    isChanged: false,
  };
}

// The order of the Officer stays. A new urgent visit goes to the top, but below
// what was started, and a late one also below the dangerous ones there.
function insertStop(order: Stop[], stop: Stop): Stop[] {
  if (stop.level === "NORMAL") {
    return [...order, stop];
  }
  let index = order.findLastIndex(({ isStarted }) => isStarted) + 1;
  while (
    stop.level === "LATE" &&
    index < order.length &&
    order[index].level === "DANGER"
  ) {
    index++;
  }
  return [...order.slice(0, index), stop, ...order.slice(index)];
}

// Takes out what is finished, and adds what is new.
export function updatePlan(
  plan: RoutePlan,
  stops: Stop[],
  now = new Date(),
): RoutePlan {
  if (plan.day !== dayInCity(now)) {
    return createPlan(stops, undefined, now);
  }
  const byKey = new Map(stops.map((stop) => [stop.key, stop]));
  const skipped = plan.skipped.filter((key) => byKey.has(key));
  const known = plan.order.flatMap((key) => byKey.get(key) ?? []);
  const added = stops.filter(
    ({ key }) => !plan.order.includes(key) && !skipped.includes(key),
  );
  // From the last to the first, so that the most urgent one ends at the top.
  const order = suggestOrder(added)
    .reverse()
    .filter(({ level }) => level !== "NORMAL")
    .reduce(insertStop, known);
  const normal = suggestOrder(added).filter(({ level }) => level === "NORMAL");
  return {
    ...plan,
    skipped,
    order: [...order, ...normal].map(({ key }) => key),
  };
}

export function moveStop(plan: RoutePlan, key: string, by: -1 | 1): RoutePlan {
  const from = plan.order.indexOf(key);
  const to = from + by;
  if (from < 0 || to < 0 || to >= plan.order.length) {
    return plan;
  }
  const order = [...plan.order];
  [order[from], order[to]] = [order[to], order[from]];
  return { ...plan, order, isChanged: true };
}

export function skipStop(plan: RoutePlan, key: string): RoutePlan {
  return {
    ...plan,
    order: plan.order.filter((other) => other !== key),
    skipped: [...plan.skipped, key],
    isChanged: true,
  };
}

// It comes back at the place of a new visit.
export function unskipStop(
  plan: RoutePlan,
  stops: Stop[],
  key: string,
  now = new Date(),
): RoutePlan {
  const skipped = plan.skipped.filter((other) => other !== key);
  return updatePlan({ ...plan, skipped, isChanged: true }, stops, now);
}

export function readRoute(plan: RoutePlan, stops: Stop[]) {
  const find = (keys: string[]) =>
    keys.flatMap((key) => stops.find((stop) => stop.key === key) ?? []);
  return { route: find(plan.order), skipped: find(plan.skipped) };
}

export function urgencyText(stop: Stop): string | null {
  if (stop.level === "DANGER") {
    return stop.isHighRisk ? "High risk" : "High priority";
  }
  return stop.level === "LATE" ? "Waiting too long" : null;
}

export function formatDistance(metres: number): string {
  return metres < 1000
    ? `${Math.round(metres / 10) * 10} m`
    : `${(metres / 1000).toFixed(1)} km`;
}
