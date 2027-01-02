import type { RequestHandler } from "express";
import type { ReportConfig } from "./config";
import { outline } from "./domain/cityBoundary";

// Needs no login. The app keeps it, to warn about a pin outside the city and to
// offer a voice message also without signal.
export function getCity({
  boundaryMarginM,
  voice,
}: Pick<ReportConfig, "boundaryMarginM" | "voice">): RequestHandler {
  return (_req, res) => {
    res.json({
      outline,
      marginM: boundaryMarginM,
      voice: voice.isOn
        ? {
            maxSeconds: voice.maxSeconds,
            waitSeconds: voice.waitMs / 1000,
          }
        : null,
    });
  };
}
