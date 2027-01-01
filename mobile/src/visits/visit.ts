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
  length: string;
  width: string;
  notes: string;
  differenceReason: string;
}

export interface DraftErrors {
  finding?: string;
  length?: string;
  width?: string;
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

// Takes "2.4" and "2,4". Returns null if it is not a size.
export function readMetres(text: string): number | null {
  const value = text.trim().replace(",", ".");
  const metres = /^\d+(\.\d{1,2})?$/.test(value) ? Number(value) : 0;
  return metres > 0 && metres <= 1000 ? metres : null;
}

export function readDraft(
  draft: FindingDraft,
  visits: Visit[],
): { finding: NewFinding } | { errors: DraftErrors } {
  const { finding, notes, differenceReason } = draft;
  const errors: DraftErrors = {};
  // Nothing may be there to measure.
  const isSizeNeeded =
    finding !== "NOT_REPAIRED" ||
    draft.length.trim() !== "" ||
    draft.width.trim() !== "";
  const length = readMetres(draft.length);
  const width = readMetres(draft.width);
  const sizeError = "Enter metres, such as 2.4";

  if (!finding) {
    errors.finding = "Choose what you found";
  }
  if (isSizeNeeded && length === null) {
    errors.length = sizeError;
  }
  if (isSizeNeeded && width === null) {
    errors.width = sizeError;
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
      lengthM: length ?? undefined,
      widthM: width ?? undefined,
      notes: notes.trim(),
      differenceReason: isDifferent ? differenceReason.trim() : "",
    },
  };
}
