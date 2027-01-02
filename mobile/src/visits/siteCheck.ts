import type {
  CheckFinding,
  NewCheckFinding,
  ProblemSize,
} from "../api/siteChecks";

export const CHECK_FINDINGS: Record<CheckFinding, string> = {
  CONFIRMED: "Confirmed",
  NOT_FOUND: "Not found",
};

export const SIZES: Record<ProblemSize, { name: string; meaning: string }> = {
  SMALL: { name: "Small", meaning: "under 30 cm across" },
  MEDIUM: { name: "Medium", meaning: "30 cm to 1 m across" },
  LARGE: { name: "Large", meaning: "over 1 m across" },
};

export interface CheckDraft {
  finding?: CheckFinding;
  size?: ProblemSize;
  notes: string;
}

export interface CheckErrors {
  finding?: string;
  size?: string;
  notes?: string;
}

export function readCheckDraft({
  finding,
  size,
  notes,
}: CheckDraft): { finding: NewCheckFinding } | { errors: CheckErrors } {
  if (!finding) {
    return { errors: { finding: "Choose what you found" } };
  }
  const text = notes.trim();
  if (finding === "NOT_FOUND") {
    return text
      ? { finding: { finding, notes: text } }
      : { errors: { notes: "Write where you looked" } };
  }
  return size
    ? { finding: { finding, size, notes: text } }
    : { errors: { size: "Choose a size" } };
}
