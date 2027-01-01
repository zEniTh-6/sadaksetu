import type { Coordinates, PhoneLocation } from "../report/draft";

export type MapMessage =
  { type: "ready" } | { type: "tilesFailed" } | ({ type: "pin" } & Coordinates);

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
  } catch {
    // Not one of our messages.
  }
  return undefined;
}

// Six decimals are about 10 cm, and what the database keeps.
function roundPlace(degrees: number): number {
  return Math.round(degrees * 1e6) / 1e6;
}

export function showPinScript({ latitude, longitude }: Coordinates): string {
  return `window.showPin(${latitude}, ${longitude}); true;`;
}

export const FIX_PIN_SCRIPT = "window.fixPin(); true;";

export function showPhoneScript(location: PhoneLocation): string {
  if (location.state !== "found") {
    return "true;";
  }
  const { latitude, longitude, accuracyM } = location;
  return `window.showPhone(${latitude}, ${longitude}, ${accuracyM ?? 0}); true;`;
}
