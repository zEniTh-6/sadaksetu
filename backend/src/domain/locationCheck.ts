import { distanceM, type Location } from "./geo";

export interface LocationCheckConfig {
  mismatchM: number;
  accuracyFactor: number;
  goodAccuracyM: number;
}

export interface LocationFlag {
  type: "LOCATION_MISMATCH" | "SUSPICIOUS";
  reason: string;
}

// The accuracy is null when the phone did not report it. The place is then
// judged by the fixed limit alone, and never called suspicious.
export function checkLocation(
  selected: Location,
  device: Location | null,
  accuracyM: number | null,
  config: LocationCheckConfig,
): LocationFlag[] {
  if (!device) {
    return [];
  }
  const distance = Math.round(distanceM(selected, device));
  const limit = Math.max(
    config.mismatchM,
    config.accuracyFactor * (accuracyM ?? 0),
  );
  if (distance <= limit) {
    return [];
  }

  const accuracy =
    accuracyM === null
      ? "accuracy not reported"
      : `accuracy ${Math.round(accuracyM)} m`;
  const flags: LocationFlag[] = [
    {
      type: "LOCATION_MISMATCH",
      reason: `The phone was ${distance} m from the chosen place (${accuracy})`,
    },
  ];
  if (accuracyM !== null && accuracyM <= config.goodAccuracyM) {
    flags.push({
      type: "SUSPICIOUS",
      reason: `The phone was ${distance} m away although its location was good (${accuracy})`,
    });
  }
  return flags;
}
