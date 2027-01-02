import type { IconName } from "./icons";
import type { ColorName } from "./tokens";

export type IssueStatus =
  "REPORTED" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED";

export interface PillStyle {
  label: string;
  background: ColorName;
  border: ColorName;
  text: ColorName;
  icon?: IconName;
}

export const statusPills: Record<IssueStatus, PillStyle> = {
  REPORTED: {
    label: "Reported",
    background: "surface",
    border: "dot",
    text: "textMuted",
  },
  ACKNOWLEDGED: {
    label: "Acknowledged",
    background: "greenPill",
    border: "greenPillBorder",
    text: "textGreenDark",
  },
  IN_PROGRESS: {
    label: "In Progress",
    background: "goldPill",
    border: "gold",
    text: "textOnGold",
  },
  RESOLVED: {
    label: "Fixed · verified",
    background: "greenSoft",
    border: "greenSoft",
    text: "primaryBorder",
    icon: "checkCircle",
  },
};

// For a repaired issue with an open dispute, which is not "Fixed" until an
// Admin has decided.
export const checkedAgainPill: PillStyle = {
  label: "Being checked again",
  background: "goldPale",
  border: "goldPaleBorder",
  text: "textOnGold",
  icon: "history",
};

export type ClosureType = "REJECTED" | "DUPLICATE" | "WITHDRAWN";

// A closed report keeps its status, but the pill says how it ended.
export const closurePills: Record<ClosureType, PillStyle> = {
  REJECTED: {
    label: "Not accepted",
    background: "surfaceSoft",
    border: "dot",
    text: "text",
    icon: "close",
  },
  DUPLICATE: {
    label: "Same as another report",
    background: "surfaceSoft",
    border: "dot",
    text: "text",
    icon: "group",
  },
  WITHDRAWN: {
    label: "Withdrawn",
    background: "surfaceSoft",
    border: "dot",
    text: "text",
    icon: "close",
  },
};

export type Priority = "HIGH" | "NORMAL" | "LOW";

// The names of the levels are settings of the backend, so they are not here.
export const priorityPills: Record<Priority, Omit<PillStyle, "label">> = {
  HIGH: {
    background: "goldPale",
    border: "goldPaleBorder",
    text: "textOnGold",
    icon: "error",
  },
  NORMAL: { background: "greenPale", border: "greenPaleBorder", text: "text" },
  LOW: { background: "surfaceSoft", border: "border", text: "textMuted" },
};

export type FlagType =
  | "SUSPICIOUS"
  | "PENDING_REVIEW"
  | "RECURRING"
  | "ESCALATED"
  | "DISPUTED"
  | "LOCATION_MISMATCH"
  | "PHOTO_REUSED"
  | "TIME_MISMATCH"
  | "AI_INVALID"
  | "AI_UNCERTAIN"
  | "VALIDATION_PENDING"
  | "OUTSIDE_BOUNDARY"
  | "MISSED_PROGRESS"
  | "REPAIR_MISMATCH"
  | "DAMAGE_VISIBLE";

export type FlagTone = "attention" | "waiting";

export const flagTones: Record<
  FlagTone,
  { background: ColorName; border: ColorName; text: ColorName; icon: IconName }
> = {
  attention: {
    background: "goldPale",
    border: "goldPaleBorder",
    text: "textOnGold",
    icon: "flag",
  },
  waiting: {
    background: "surfaceSoft",
    border: "border",
    text: "textMuted",
    icon: "schedule",
  },
};

// For staff screens only. A citizen never sees a flag.
export const flags: Record<FlagType, { label: string; tone: FlagTone }> = {
  SUSPICIOUS: { label: "Suspicious", tone: "attention" },
  PENDING_REVIEW: { label: "Pending review", tone: "waiting" },
  RECURRING: { label: "Recurring", tone: "attention" },
  ESCALATED: { label: "Escalated", tone: "attention" },
  DISPUTED: { label: "Disputed", tone: "attention" },
  LOCATION_MISMATCH: { label: "Location mismatch", tone: "attention" },
  PHOTO_REUSED: { label: "Photo reused", tone: "attention" },
  TIME_MISMATCH: { label: "Check the time", tone: "attention" },
  AI_INVALID: { label: "Not a pothole?", tone: "attention" },
  AI_UNCERTAIN: { label: "Photo check unsure", tone: "attention" },
  VALIDATION_PENDING: { label: "Check pending", tone: "waiting" },
  OUTSIDE_BOUNDARY: { label: "Outside city", tone: "attention" },
  MISSED_PROGRESS: { label: "Daily photo missed", tone: "attention" },
  REPAIR_MISMATCH: { label: "Repair not found", tone: "attention" },
  DAMAGE_VISIBLE: { label: "Damage may be visible", tone: "attention" },
};
