import type {
  Finding,
  NewFinding,
  OpenSubmission,
  Visit,
  VisitToMake,
} from "../api/visits";

export const FINDINGS: Record<Finding, string> = {
  REPAIRED: "Repaired",
  PARTLY_REPAIRED: "Partly repaired",
  NOT_REPAIRED: "Not repaired",
};

export const VISIT_STATES: Record<VisitToMake["ownVisit"], string> = {
  NONE: "Visit the place",
  STARTED: "Save what you found",
  FINISHED: "Decide on the web",
};

export interface FindingDraft {
  finding?: Finding;
  notes: string;
  differenceReason: string;
}

export interface DraftErrors {
  finding?: string;
  differenceReason?: string;
}

export function openVisit(submission: OpenSubmission): Visit | undefined {
  return submission.visits.find((visit) => visit.isOwn && !visit.finishedAt);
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
      differenceReason: isDifferent ? differenceReason.trim() : "",
    },
  };
}
