import * as Location from "expo-location";
import type { PhoneLocation } from "./draft";

const LONGEST_WAIT_MS = 20_000;

export async function findPhoneLocation(): Promise<PhoneLocation> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) {
      return { state: "denied" };
    }
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      waitUntilTooLate(),
    ]);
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

// Indoors, a phone may search for its location without an end.
function waitUntilTooLate(): Promise<undefined> {
  return new Promise((resolve) =>
    setTimeout(() => resolve(undefined), LONGEST_WAIT_MS),
  );
}
