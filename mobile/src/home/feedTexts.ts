import type { IconName } from "@sadaksetu/tokens";
import type { FeedIssue, UpdateType } from "../api/feed";
import { daysBetween, formatDay, formatDayAndMonth } from "../lib/dates";

const UPDATES: Record<UpdateType, string> = {
  REPORTED: "Report received. An Officer will review it.",
  ACCEPTED: "An SMKC Officer accepted this report.",
  PLANNED: "The repair is planned.",
  REPAIR_STARTED: "The repair has started.",
  REPAIR_SENT: "The repair is being checked.",
  REOPENED: "The repair was not finished. SMKC is working on it again.",
  RESOLVED: "Repaired, and checked on site by SMKC.",
  CHECKED_AGAIN: "Somebody said it is not fixed. SMKC is checking it again.",
};

export function titleOf({ createdAt }: FeedIssue): string {
  return `Pothole reported on ${formatDayAndMonth(createdAt)}`;
}

export function ageOf(issue: FeedIssue, now = new Date()): string {
  const { createdAt, resolvedAt, isBeingChecked } = issue;
  if (resolvedAt && !isBeingChecked) {
    const days = daysBetween(resolvedAt, now);
    return days <= 0
      ? "Fixed today"
      : days === 1
        ? "Fixed yesterday"
        : `Fixed ${days} days ago`;
  }
  const days = daysBetween(createdAt, now);
  return days <= 0
    ? "Reported today"
    : `Open ${days} ${days === 1 ? "day" : "days"}`;
}

export function formatDistance(metres: number): string {
  const rounded = Math.round(metres / 10) * 10;
  return rounded < 1000
    ? `${rounded} m away`
    : `${(metres / 1000).toFixed(1)} km away`;
}

// The ward of the place, never the one of the person who reported it.
export function placeOf({ wardNumber, distanceM }: FeedIssue): string {
  return [
    wardNumber !== null && `Reported in Ward ${wardNumber}`,
    distanceM !== null && formatDistance(distanceM),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function updateOf(
  { update }: FeedIssue,
  now = new Date(),
): { icon: IconName; heading: string; text: string } {
  const isFixed = update.type === "RESOLVED";
  return {
    icon: isFixed ? "verified" : "accountBalance",
    heading: isFixed ? "PUBLIC WORKS SIGN-OFF" : "SMKC MUNICIPAL UPDATE",
    text: `${UPDATES[update.type]} ${formatDay(update.at, now)}`,
  };
}

export function peopleText(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"} affected`;
}

export function shareText(issue: FeedIssue): string {
  return [
    `${titleOf(issue)}${issue.wardNumber === null ? "" : ` in Ward ${issue.wardNumber}`}, ${issue.reference}.`,
    UPDATES[issue.update.type],
    "See it in the SadakSetu app of SMKC.",
  ].join(" ");
}
