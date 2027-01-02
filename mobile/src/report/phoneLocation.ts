import * as Location from "expo-location";
import type { Coordinates, PhoneLocation } from "./draft";

const LONGEST_WAIT_MS = 20_000;
// Without signal a phone finds its place by satellite only, which takes longer.
export const PATIENT_WAIT_MS = 60_000;
const FRESH = { maxAge: 60_000, requiredAccuracy: 50 };
const ROUGH_WAIT_MS = 6_000;

export async function findPhoneLocation(
  waitMs = LONGEST_WAIT_MS,
): Promise<PhoneLocation> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      return { state: "denied" };
    }
    const position =
      (await Location.getLastKnownPositionAsync(FRESH)) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
        waitUntilTooLate(waitMs),
      ]));
    if (!position) {
      return { state: "unavailable" };
    }
    const { latitude, longitude, accuracy } = position.coords;
    return { state: "found", latitude, longitude, accuracyM: accuracy };
  } catch {
    // Location is switched off on the phone.
    return { state: "unavailable" };
  }
}

// About 100 m, which is enough for a list and does not say where somebody lives.
export async function findRoughPlace(): Promise<Coordinates | undefined> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      return undefined;
    }
    const position =
      (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 })) ??
      (await Promise.race([
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }),
        waitUntilTooLate(ROUGH_WAIT_MS),
      ]));
    return position ? roundToList(position.coords) : undefined;
  } catch {
    return undefined;
  }
}

// Only to show the right part of the map while the phone is still searching.
export async function findLastPlace(): Promise<Coordinates | undefined> {
  try {
    const position = await Location.getLastKnownPositionAsync({
      maxAge: 60 * 60_000,
    });
    return position?.coords;
  } catch {
    return undefined;
  }
}

// Without asking for the permission.
export async function findKnownRoughPlace(): Promise<Coordinates | undefined> {
  try {
    const { granted } = await Location.getForegroundPermissionsAsync();
    return granted ? await findRoughPlace() : undefined;
  } catch {
    return undefined;
  }
}

export function roundToList({ latitude, longitude }: Coordinates): Coordinates {
  const round = (degrees: number) => Math.round(degrees * 1000) / 1000;
  return { latitude: round(latitude), longitude: round(longitude) };
}

// Indoors, a phone may search for its location without an end.
function waitUntilTooLate(waitMs: number): Promise<undefined> {
  return new Promise((resolve) => setTimeout(() => resolve(undefined), waitMs));
}
