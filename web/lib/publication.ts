import { getJson, postJson } from "./api";
import type { IssueSummary } from "./issues";

export interface RepairsToPublish {
  issues: IssueSummary[];
  page: number;
  pageSize: number;
  total: number;
}

const photoPath = (issueId: number, photoId: number) =>
  `/officer/issues/${issueId}/photos/${photoId}`;

export async function publishPhoto(
  issueId: number,
  photoId: number,
): Promise<void> {
  await postJson(`${photoPath(issueId, photoId)}/publish`);
}

export async function unpublishPhoto(
  issueId: number,
  photoId: number,
  reason: string,
): Promise<void> {
  await postJson(`${photoPath(issueId, photoId)}/unpublish`, { reason });
}

export function getRepairsToPublish(page: number): Promise<RepairsToPublish> {
  return getJson(`/officer/repairs-to-publish?page=${page}`);
}

export interface PublicPhoto {
  id: number;
  issueId: number;
  reference: string;
  kind: "REPORT" | "REPAIR" | "INSPECTION";
  description: string;
  thumbnailUrl: string;
}

export interface PublicPhotos {
  photos: PublicPhoto[];
  page: number;
  pageSize: number;
  total: number;
}

export function getPublicPhotos(page: number): Promise<PublicPhotos> {
  return getJson(`/officer/public-photos?page=${page}`);
}
