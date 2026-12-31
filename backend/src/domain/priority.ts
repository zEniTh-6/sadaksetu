import type { SensitivePlace } from "./sensitivePlaces";

export const PRIORITIES = ["LOW", "NORMAL", "HIGH"] as const;

export type Priority = (typeof PRIORITIES)[number];

export interface PriorityConfig {
  names: Record<Priority, string>;
  highFrom: number;
  normalFrom: number;
  maxPoints: {
    aiRisk: number;
    supporters: number;
    timeSpread: number;
    sensitivePlace: number;
    recurring: number;
  };
  fullSupporters: number;
  fullSpreadDays: number;
  newAccountDays: number;
  newAccountLimit: number;
  sensitiveRadiusM: number;
  sensitiveMinimum: Priority | null;
}

// Everyone who reported or supported the issue or one of its duplicates, each
// person once.
export interface SupportEvidence {
  people: number;
  // People whose account was new when they reported or supported.
  newAccounts: number;
  // Between the first and the last person with an older account.
  spreadDays: number;
}

export interface PriorityEvidence {
  // From 0 to 1, or null while there is no result.
  aiRisk: number | null;
  support: SupportEvidence;
  sensitivePlace: SensitivePlace | null;
  isRecurring: boolean;
}

interface Points {
  points: number;
  maxPoints: number;
}

export type PriorityFactor = Points &
  (
    | { type: "AI_RISK"; value: number | null }
    | {
        type: "SUPPORTERS";
        value: {
          people: number;
          newAccounts: number;
          counted: number;
          isLowDiversity: boolean;
        };
      }
    | { type: "TIME_SPREAD"; value: { days: number } }
    | { type: "SENSITIVE_PLACE"; value: SensitivePlace | null }
    | { type: "RECURRING"; value: boolean }
  );

export interface PrioritySuggestion {
  priority: Priority;
  // The sum of the points of all factors.
  score: number;
  isRaisedToMinimum: boolean;
  isWithoutAiRisk: boolean;
  usesPlaceholder: boolean;
  factors: PriorityFactor[];
}

export function suggestPriority(
  evidence: PriorityEvidence,
  config: PriorityConfig,
): PrioritySuggestion {
  const { aiRisk, support, sensitivePlace, isRecurring } = evidence;
  const { maxPoints } = config;

  // New accounts are easy to create in large numbers, so together they count
  // as a few people only.
  const counted =
    support.people -
    support.newAccounts +
    Math.min(support.newAccounts, config.newAccountLimit);

  const factors: PriorityFactor[] = [
    {
      type: "AI_RISK",
      value: aiRisk,
      ...share(maxPoints.aiRisk, aiRisk ?? 0),
    },
    {
      type: "SUPPORTERS",
      value: {
        people: support.people,
        newAccounts: support.newAccounts,
        counted,
        isLowDiversity: counted < support.people,
      },
      ...share(maxPoints.supporters, counted / config.fullSupporters),
    },
    {
      type: "TIME_SPREAD",
      value: { days: roundToTenth(support.spreadDays) },
      ...share(
        maxPoints.timeSpread,
        support.spreadDays / config.fullSpreadDays,
      ),
    },
    {
      type: "SENSITIVE_PLACE",
      value: sensitivePlace,
      ...share(maxPoints.sensitivePlace, sensitivePlace ? 1 : 0),
    },
    {
      type: "RECURRING",
      value: isRecurring,
      ...share(maxPoints.recurring, isRecurring ? 1 : 0),
    },
  ];

  const score = roundToTenth(
    factors.reduce((sum, factor) => sum + factor.points, 0),
  );
  const fromScore = priorityForScore(score, config);
  const minimum = sensitivePlace ? config.sensitiveMinimum : null;
  const isRaisedToMinimum = minimum !== null && isLower(fromScore, minimum);
  return {
    priority: isRaisedToMinimum ? minimum : fromScore,
    score,
    isRaisedToMinimum,
    isWithoutAiRisk: aiRisk === null,
    usesPlaceholder: sensitivePlace?.isPlaceholder ?? false,
    factors,
  };
}

function priorityForScore(score: number, config: PriorityConfig): Priority {
  if (score >= config.highFrom) {
    return "HIGH";
  }
  return score >= config.normalFrom ? "NORMAL" : "LOW";
}

function isLower(a: Priority, b: Priority): boolean {
  return PRIORITIES.indexOf(a) < PRIORITIES.indexOf(b);
}

// Rounded here, so that the points an Officer sees add up to the score.
function share(maxPoints: number, part: number): Points {
  const clamped = Math.min(1, Math.max(0, part));
  return { points: roundToTenth(maxPoints * clamped), maxPoints };
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}
