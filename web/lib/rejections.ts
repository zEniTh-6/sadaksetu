import { getJson, postJson } from "./api";
import type { IssueSummary, Question } from "./issues";
import type { SiteCheck } from "./siteChecks";

export interface RejectionToDecide extends IssueSummary {
  details: string;
  waitingSince: string;
}

export interface Rejection extends IssueSummary {
  rejectedBy: string | null;
  questions: Question[];
  siteChecks: SiteCheck[];
  detail: {
    id: number;
    details: string;
    sentAt: string;
    photo: { photoUrl: string } | null;
    decision: "UNDONE" | "KEPT" | null;
    decisionReason: string | null;
    decidedAt: string | null;
  };
}

export async function getRejections(): Promise<RejectionToDecide[]> {
  const { rejections } = await getJson<{ rejections: RejectionToDecide[] }>(
    "/admin/rejections",
  );
  return rejections;
}

export async function getRejection(id: number): Promise<Rejection> {
  const { issue } = await getJson<{ issue: Rejection }>(
    `/admin/rejections/${id}`,
  );
  return issue;
}

export async function decideRejection(
  { id, detail }: Rejection,
  action: "undo" | "keep",
  reason: string,
): Promise<Rejection> {
  const { issue } = await postJson<{ issue: Rejection }>(
    `/admin/rejections/${id}/${action}`,
    { detailId: detail.id, reason },
  );
  return issue;
}
