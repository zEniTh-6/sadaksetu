import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { isInside, type Location } from "./geo";

const FILE = path.join(__dirname, "../../data/wards.geojson");

const ring = z.array(z.tuple([z.number(), z.number()]).rest(z.number())).min(4);
const wardFile = z.object({
  features: z.array(
    z.object({
      properties: z.object({ ward: z.number().int().min(1).max(999) }),
      geometry: z.discriminatedUnion("type", [
        z.object({
          type: z.literal("Polygon"),
          coordinates: z.array(ring).min(1),
        }),
        z.object({
          type: z.literal("MultiPolygon"),
          coordinates: z.array(z.array(ring).min(1)).min(1),
        }),
      ]),
    }),
  ),
});

interface Ward {
  number: number;
  polygons: [longitude: number, latitude: number][][][];
}

let wards: Ward[] = [];

// SMKC has not given the outlines yet, so the file may be missing.
export function loadWards(file = FILE): void {
  wards = existsSync(file) ? readWards(readFileSync(file, "utf8")) : [];
}

function readWards(text: string): Ward[] {
  const result = wardFile.safeParse(JSON.parse(text));
  if (!result.success) {
    throw new Error(`The ward file is not valid:\n${result.error.message}`);
  }
  return result.data.features.map(({ properties, geometry }) => ({
    number: properties.ward,
    polygons: (geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.coordinates
    ).map((rings) =>
      rings.map((points) =>
        points.map(([longitude, latitude]): [number, number] => [
          longitude,
          latitude,
        ]),
      ),
    ),
  }));
}

export function wardNumbers(): number[] {
  return [...new Set(wards.map(({ number }) => number))].sort((a, b) => a - b);
}

// Null outside all wards, and while there are no outlines.
export function findWard(place: Location): number | null {
  const ward = wards.find(({ polygons }) =>
    polygons.some(
      ([outline, ...holes]) =>
        isInside(place, outline) &&
        !holes.some((hole) => isInside(place, hole)),
    ),
  );
  return ward?.number ?? null;
}
