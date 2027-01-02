import type { RequestHandler } from "express";
import type { ReportConfig } from "./config";
import { outline } from "./domain/cityBoundary";

// Needs no login. The app uses it to warn about a pin outside the city, also
// without signal.
export function getCity({
  boundaryMarginM,
}: Pick<ReportConfig, "boundaryMarginM">): RequestHandler {
  return (_req, res) => {
    res.json({ outline, marginM: boundaryMarginM });
  };
}
