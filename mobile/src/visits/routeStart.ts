import * as Location from "expo-location";
import type { RouteLimits } from "../api/visits";
import type { Coordinates } from "../report/draft";

const LONGEST_WAIT_MS = 15_000;

// An old or inaccurate place is the same as none, because it would give a wrong
// order.
export function isUsable(
  { coords, timestamp }: Location.LocationObject,
  { maxAgeMinutes, maxErrorM }: RouteLimits,
  now: number,
): boolean {
  return (
    now - timestamp <= maxAgeMinutes * 60_000 &&
    coords.accuracy !== null &&
    coords.accuracy <= maxErrorM
  );
}

// Only used to order the visits. It is not stored and not sent.
export async function findRouteStart(
  limits: RouteLimits,
): Promise<Coordinates | undefined> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      return undefined;
    }
    const last = await Location.getLastKnownPositionAsync();
    const position =
      last && isUsable(last, limits, Date.now())
        ? last
        : await Promise.race([
            Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            }),
            new Promise<undefined>((resolve) =>
              setTimeout(() => resolve(undefined), LONGEST_WAIT_MS),
            ),
          ]);
    if (!position || !isUsable(position, limits, Date.now())) {
      return undefined;
    }
    const { latitude, longitude } = position.coords;
    return { latitude, longitude };
  } catch {
    // Location is switched off on the phone.
    return undefined;
  }
}
