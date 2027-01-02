import { readFileSync } from "node:fs";
import path from "node:path";
import { distanceToEdgeM, isInside, type Location, type Ring } from "./geo";

const FILE = path.join(__dirname, "../../data/city-boundary.geojson");

export const outline: Ring = JSON.parse(readFileSync(FILE, "utf8")).geometry
  .coordinates[0];

export function metresOutsideCity(location: Location): number {
  return isInside(location, outline) ? 0 : distanceToEdgeM(location, outline);
}
