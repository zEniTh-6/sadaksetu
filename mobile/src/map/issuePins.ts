import { colors, icons, iconViewBox } from "@sadaksetu/tokens";
import type { ColorName, IconName, IssueStatus } from "@sadaksetu/tokens";
import type { Pin } from "../api/feed";

interface PinLook {
  label: string;
  // Every kind has its own icon, so nobody has to tell the colours apart.
  icon: IconName;
  background: ColorName;
  color: ColorName;
}

const LOOKS: Record<IssueStatus | "CHECKED_AGAIN", PinLook> = {
  REPORTED: {
    label: "Reported",
    icon: "flag",
    background: "surface",
    color: "textDark",
  },
  ACKNOWLEDGED: {
    label: "Acknowledged",
    icon: "visibility",
    background: "greenSoft",
    color: "textDark",
  },
  IN_PROGRESS: {
    label: "In progress",
    icon: "schedule",
    background: "gold",
    color: "textDark",
  },
  RESOLVED: {
    label: "Fixed",
    icon: "check",
    background: "primary",
    color: "onPrimary",
  },
  CHECKED_AGAIN: {
    label: "Being checked again",
    icon: "history",
    background: "goldPale",
    color: "textDark",
  },
};

function pinSvg({ icon, background, color }: PinLook): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="48" viewBox="0 0 40 48"><path d="M20 1C10 1 2 9 2 19c0 12 18 28 18 28s18-16 18-28C38 9 30 1 20 1Z" fill="${colors[background]}" stroke="${colors.primaryBorder}" stroke-width="2"/><svg x="10" y="9" width="20" height="20" viewBox="${iconViewBox}"><path fill="${colors[color]}" d="${icons[icon]}"/></svg></svg>`;
}

export const PIN_IMAGES = Object.fromEntries(
  Object.entries(LOOKS).map(([kind, look]) => [
    kind,
    { label: look.label, svg: pinSvg(look) },
  ]),
);

export function pinKind({ status, isBeingChecked }: Pin): keyof typeof LOOKS {
  return isBeingChecked ? "CHECKED_AGAIN" : status;
}
