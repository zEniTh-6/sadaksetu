import type { IssueStatus } from "@sadaksetu/tokens";
import type { Coordinates } from "../report/draft";
import { callApi } from "./client";

export type FeedTab = "near" | "ward" | "fixed";
export type PinList = "active" | "fixed" | "mine";

export type UpdateType =
  | "REPORTED"
  | "ACCEPTED"
  | "PLANNED"
  | "REPAIR_STARTED"
  | "REPAIR_SENT"
  | "REOPENED"
  | "RESOLVED"
  | "CHECKED_AGAIN";

export interface FeedIssue {
  id: number;
  reference: string;
  status: IssueStatus;
  isBeingChecked: boolean;
  wardNumber: number | null;
  distanceM: number | null;
  createdAt: string;
  resolvedAt: string | null;
  peopleAffected: number;
  // Only photos that an Officer marked as safe to publish.
  photos: { before: string | null; after: string | null };
  update: { type: UpdateType; at: string };
  isOwn: boolean;
  isSupported: boolean;
  canAnswer: boolean;
}

export interface Ward {
  // Empty as long as the ward boundaries are not known.
  wards: number[];
  wardNumber: number | null;
}

export interface FeedPage {
  issues: FeedIssue[];
  total: number;
  ward?: Ward;
}

export interface Pin extends Coordinates {
  id: number;
  status: IssueStatus;
  isBeingChecked: boolean;
}

export interface MapArea {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

const PAGE_SIZE = 20;

// Loads all pages that are on the screen, so the list is right after a refresh.
export async function findFeed(
  tab: FeedTab,
  pageCount: number,
  place?: Coordinates,
): Promise<FeedPage> {
  const pages = await Promise.all(
    Array.from({ length: pageCount }, (_, index) =>
      callApi<FeedPage>(
        `/feed?tab=${tab}&page=${index + 1}&pageSize=${PAGE_SIZE}${placeQuery("&", place)}`,
      ),
    ),
  );
  // An issue can move to the next page between two requests.
  const issues = new Map(
    pages.flatMap((page) => page.issues).map((issue) => [issue.id, issue]),
  );
  return { ...pages[0], issues: [...issues.values()] };
}

export async function findFeedIssue(
  id: number,
  place?: Coordinates,
): Promise<FeedIssue> {
  const { issue } = await callApi<{ issue: FeedIssue }>(
    `/feed/issues/${id}${placeQuery("?", place)}`,
  );
  return issue;
}

function placeQuery(start: "?" | "&", place?: Coordinates): string {
  return place ? `${start}lat=${place.latitude}&lng=${place.longitude}` : "";
}

export function findPins(
  show: PinList,
  { minLat, minLng, maxLat, maxLng }: MapArea,
): Promise<{ pins: Pin[]; hasMore: boolean }> {
  return callApi(
    `/feed/map?show=${show}&minLat=${minLat}&minLng=${minLng}&maxLat=${maxLat}&maxLng=${maxLng}`,
  );
}

export function findWard(): Promise<Ward> {
  return callApi("/me/ward");
}

export function chooseWard(wardNumber: number): Promise<Ward> {
  return callApi("/me/ward", { method: "PUT", json: { wardNumber } });
}
