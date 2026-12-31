import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { distanceM, distanceToEdgeM, type Location } from "./geo";

export interface SensitivePlace {
  name: string;
  type: "SCHOOL" | "HOSPITAL" | "MAJOR_ROAD";
  distanceM: number;
  // Invented data that SMKC still has to replace.
  isPlaceholder: boolean;
}

// GeoJSON order: longitude first.
const position = z.tuple([
  z.number().min(-180).max(180),
  z.number().min(-90).max(90),
]);

const placesFile = z.object({
  features: z.array(
    z.object({
      properties: z.object({
        name: z.string().min(1),
        type: z.enum(["SCHOOL", "HOSPITAL", "MAJOR_ROAD"]),
        placeholder: z.boolean().default(false),
      }),
      geometry: z.discriminatedUnion("type", [
        z.object({ type: z.literal("Point"), coordinates: position }),
        z.object({
          type: z.literal("LineString"),
          coordinates: z.array(position).min(2),
        }),
      ]),
    }),
  ),
});

type Feature = z.infer<typeof placesFile>["features"][number];

const FILE = path.join(__dirname, "../../data/sensitive-places.geojson");

const features = parsePlaces(readFileSync(FILE, "utf8"));

export function parsePlaces(geojson: string): Feature[] {
  const result = placesFile.safeParse(JSON.parse(geojson));
  if (!result.success) {
    throw new Error(
      `Invalid sensitive-places.geojson:\n${z.prettifyError(result.error)}`,
    );
  }
  return result.data.features;
}

export function findSensitivePlace(
  location: Location,
  radiusM: number,
  places = features,
): SensitivePlace | null {
  let nearest: SensitivePlace | null = null;
  for (const { properties, geometry } of places) {
    const metres = distanceTo(location, geometry);
    if (metres <= radiusM && (!nearest || metres < nearest.distanceM)) {
      nearest = {
        name: properties.name,
        type: properties.type,
        distanceM: metres,
        isPlaceholder: properties.placeholder,
      };
    }
  }
  return nearest && { ...nearest, distanceM: Math.round(nearest.distanceM) };
}

function distanceTo(location: Location, geometry: Feature["geometry"]): number {
  if (geometry.type === "LineString") {
    return distanceToEdgeM(location, geometry.coordinates);
  }
  const [longitude, latitude] = geometry.coordinates;
  return distanceM(location, { latitude, longitude });
}
