import type { MapArea, Pin } from "../api/feed";
import type { Coordinates, PhoneLocation } from "../report/draft";
import { pinKind } from "./issuePins";

export type MapMessage =
  | { type: "ready" }
  | { type: "tilesFailed" }
  | ({ type: "pin" } & Coordinates)
  | { type: "issue"; id: number }
  | ({ type: "area" } & MapArea);

export function readMapMessage(data: string): MapMessage | undefined {
  try {
    const message = JSON.parse(data) as Partial<Record<string, unknown>>;
    if (message.type === "ready" || message.type === "tilesFailed") {
      return { type: message.type };
    }
    const { latitude, longitude } = message;
    if (
      message.type === "pin" &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude)
    ) {
      return {
        type: "pin",
        latitude: roundPlace(latitude as number),
        longitude: roundPlace(longitude as number),
      };
    }
    if (message.type === "issue" && Number.isInteger(message.id)) {
      return { type: "issue", id: message.id as number };
    }
    const { minLat, minLng, maxLat, maxLng } = message;
    if (
      message.type === "area" &&
      [minLat, minLng, maxLat, maxLng].every(Number.isFinite)
    ) {
      return {
        type: "area",
        minLat: limitTo(90, minLat as number),
        minLng: limitTo(180, minLng as number),
        maxLat: limitTo(90, maxLat as number),
        maxLng: limitTo(180, maxLng as number),
      };
    }
  } catch {
    // Not one of our messages.
  }
  return undefined;
}

// A map that shows the whole world goes past its edges.
function limitTo(most: number, degrees: number): number {
  return roundPlace(Math.min(most, Math.max(-most, degrees)));
}

// Six decimals are about 10 cm, and what the database keeps.
function roundPlace(degrees: number): number {
  return Math.round(degrees * 1e6) / 1e6;
}

export function showPinScript({ latitude, longitude }: Coordinates): string {
  return `window.showPin(${latitude}, ${longitude}); true;`;
}

// Moves the map, but places no pin.
export function lookAtScript({ latitude, longitude }: Coordinates): string {
  return `window.lookAt(${latitude}, ${longitude}); true;`;
}

export const FIX_PIN_SCRIPT = "window.fixPin(); true;";

export function showPhoneScript(location: PhoneLocation): string {
  if (location.state !== "found") {
    return "true;";
  }
  const { latitude, longitude, accuracyM } = location;
  return `window.showPhone(${latitude}, ${longitude}, ${accuracyM ?? 0}); true;`;
}

export function showPinsScript(pins: Pin[], selectedId?: number): string {
  const issues = pins.map((pin) => ({
    id: pin.id,
    latitude: pin.latitude,
    longitude: pin.longitude,
    kind: pinKind(pin),
  }));
  return `window.showPins(${JSON.stringify(issues)}, ${selectedId ?? null}); true;`;
}

export function goToScript({ latitude, longitude }: Coordinates): string {
  return `window.goTo(${latitude}, ${longitude}); true;`;
}

export function showOwnPinScript({ latitude, longitude }: Coordinates): string {
  return `window.showOwnPin(${latitude}, ${longitude}); true;`;
}
