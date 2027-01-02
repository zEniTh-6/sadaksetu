import type {
  Finding,
  NewFinding,
  OpenSubmission,
  Visit,
  VisitToMake,
} from "../api/visits";
import { formatDateTime } from "../lib/dates";
import { isWaiting, type Action, type QueuedItem } from "../offline/actions";
import { photoUri } from "../offline/queueFiles";

export const FINDINGS: Record<Finding, string> = {
  REPAIRED: "Repaired",
  PARTLY_REPAIRED: "Partly repaired",
  NOT_REPAIRED: "Not repaired",
};

// Proposed, SMKC to confirm.
export const FINDING_MEANINGS: Record<Finding, string> = {
  REPAIRED:
    "The whole pothole is filled, level and safe. Small cosmetic points go in the notes.",
  PARTLY_REPAIRED:
    "Some work is done, but part of the pothole is still open, uneven or unsafe.",
  NOT_REPAIRED: "No real repair, or the wrong place.",
};

export function isToVisit(
  visit: Pick<VisitToMake, "waitingFor" | "ownVisit">,
): boolean {
  return visit.waitingFor === "VISIT" || visit.ownVisit === "STARTED";
}

export function visitState(
  visit: Pick<VisitToMake, "waitingFor" | "waitingSince" | "ownVisit">,
): string {
  const since = `since ${formatDateTime(visit.waitingSince)}`;
  if (visit.ownVisit === "STARTED") {
    return "Save what you found";
  }
  return visit.waitingFor === "VISIT"
    ? `Waiting for a visit ${since}`
    : `Waiting for the Admin ${since}`;
}

export function decisionText({
  state,
  decidedFinding,
}: Pick<OpenSubmission, "state" | "decidedFinding">): string {
  if (state === "APPROVED") {
    return "This repair was approved";
  }
  return decidedFinding === "PARTLY_REPAIRED"
    ? "This repair was sent back to finish"
    : "This repair was rejected";
}

export interface FindingDraft {
  finding?: Finding;
  notes: string;
  differenceReason: string;
}

export interface DraftErrors {
  finding?: string;
  differenceReason?: string;
}

// A visit from before the last request of the Admin does not count for it.
export function openVisit(
  submission: OpenSubmission,
  revisitId: number | null,
): Visit | undefined {
  return submission.visits.find(
    (visit) =>
      visit.isOwn && !visit.finishedAt && visit.revisitOf === revisitId,
  );
}

export interface QueuedVisit {
  // The own site photos that still wait on the phone.
  photos: { uri: string; capturedAt: string }[];
  hasFinding: boolean;
}

export function queuedVisit(
  items: QueuedItem[],
  isSame: (action: Action) => boolean,
): QueuedVisit {
  const own = items.filter((item) => isWaiting(item) && isSame(item.action));
  return {
    photos: own.flatMap((item) =>
      item.photos.map(({ name, capturedAt }) => ({
        uri: photoUri(item, name),
        capturedAt,
      })),
    ),
    hasFinding: own.some(({ action }) => "finding" in action),
  };
}

export function differsFromEarlier(
  finding: Finding | undefined,
  visits: Visit[],
): boolean {
  return (
    finding !== undefined &&
    visits.some((visit) => visit.finding && visit.finding !== finding)
  );
}

export function readDraft(
  draft: FindingDraft,
  visits: Visit[],
  // Without signal, the other visits are not known.
  areVisitsKnown = true,
): { finding: NewFinding } | { errors: DraftErrors } {
  const { finding, notes, differenceReason } = draft;
  const errors: DraftErrors = {};

  if (!finding) {
    errors.finding = "Choose what you found";
  }
  const isDifferent = differsFromEarlier(finding, visits);
  if (isDifferent && !differenceReason.trim()) {
    errors.differenceReason = "Say why your finding differs";
  }
  if (!finding || Object.keys(errors).length > 0) {
    return { errors };
  }
  return {
    finding: {
      finding,
      notes: notes.trim(),
      differenceReason:
        isDifferent || !areVisitsKnown ? differenceReason.trim() : "",
    },
  };
}
