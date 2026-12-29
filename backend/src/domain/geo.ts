export interface Location {
  latitude: number;
  longitude: number;
}

export interface Box {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

// GeoJSON order: longitude first.
export type Ring = [longitude: number, latitude: number][];

const EARTH_RADIUS_M = 6_371_000;
const METRES_PER_DEGREE = (Math.PI * EARTH_RADIUS_M) / 180;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function distanceM(a: Location, b: Location): number {
  const halfLatitude = toRadians(b.latitude - a.latitude) / 2;
  const halfLongitude = toRadians(b.longitude - a.longitude) / 2;
  const h =
    Math.sin(halfLatitude) ** 2 +
    Math.cos(toRadians(a.latitude)) *
      Math.cos(toRadians(b.latitude)) *
      Math.sin(halfLongitude) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

// The box is 1% larger than the radius, so that rounding cannot drop an issue
// at the edge. Its corners are further away than the radius.
export function boxAround(centre: Location, radiusM: number): Box {
  const latitudeDelta = (radiusM * 1.01) / METRES_PER_DEGREE;
  const longitudeDelta = latitudeDelta / Math.cos(toRadians(centre.latitude));
  return {
    minLatitude: centre.latitude - latitudeDelta,
    maxLatitude: centre.latitude + latitudeDelta,
    minLongitude: centre.longitude - longitudeDelta,
    maxLongitude: centre.longitude + longitudeDelta,
  };
}

export function isInside(point: Location, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[j];
    const crosses =
      y1 > point.latitude !== y2 > point.latitude &&
      point.longitude < ((x2 - x1) * (point.latitude - y1)) / (y2 - y1) + x1;
    if (crosses) {
      inside = !inside;
    }
  }
  return inside;
}

export function distanceToEdgeM(point: Location, ring: Ring): number {
  // Flat metres around the point are accurate enough within one city.
  const scale = Math.cos(toRadians(point.latitude));
  const flat = ring.map(([longitude, latitude]) => ({
    x: (longitude - point.longitude) * METRES_PER_DEGREE * scale,
    y: (latitude - point.latitude) * METRES_PER_DEGREE,
  }));

  let nearest = Infinity;
  for (let i = 1; i < flat.length; i++) {
    const start = flat[i - 1];
    const dx = flat[i].x - start.x;
    const dy = flat[i].y - start.y;
    const length = dx * dx + dy * dy;
    const along = length === 0 ? 0 : -(start.x * dx + start.y * dy) / length;
    const clamped = Math.min(1, Math.max(0, along));
    nearest = Math.min(
      nearest,
      Math.hypot(start.x + clamped * dx, start.y + clamped * dy),
    );
  }
  return nearest;
}
