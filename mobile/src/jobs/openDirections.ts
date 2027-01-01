import { Linking, Platform } from "react-native";
import type { Coordinates } from "../report/draft";

// Opens the map app of the phone.
export async function openDirections({
  latitude,
  longitude,
}: Coordinates): Promise<void> {
  const place = `${latitude},${longitude}`;
  await Linking.openURL(
    Platform.OS === "android"
      ? `geo:${place}?q=${place}`
      : `https://maps.apple.com/?daddr=${place}`,
  );
}
