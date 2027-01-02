import type { City } from "../api/issues";
import type { Coordinates } from "../report/draft";

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const METRES_PER_DEGREE = toRadians(EARTH_RADIUS_M);

// Flat metres around the first place, which is enough within one city.
function offsetM(from: Coordinates, to: Coordinates) {
  return {
    x:
      (to.longitude - from.longitude) *
      METRES_PER_DEGREE *
      Math.cos(toRadians(from.latitude)),
    y: (to.latitude - from.latitude) * METRES_PER_DEGREE,
  };
}

export function distanceM(from: Coordinates, to: Coordinates): number {
  const { x, y } = offsetM(from, to);
  return Math.hypot(x, y);
}

// The same test as on the server, which decides in the end.
export function isOutsideCity(
  place: Coordinates,
  { outline, marginM }: City,
): boolean {
  const corners = outline.map(([longitude, latitude]) =>
    offsetM(place, { latitude, longitude }),
  );
  let isInside = false;
  let nearest = Infinity;
  for (let index = 1; index < corners.length; index++) {
    const a = corners[index - 1];
    const b = corners[index];
    if (a.y > 0 !== b.y > 0 && a.x - (a.y * (b.x - a.x)) / (b.y - a.y) > 0) {
      isInside = !isInside;
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const along =
      length === 0
        ? 0
        : Math.min(1, Math.max(0, -(a.x * dx + a.y * dy) / length));
    nearest = Math.min(nearest, Math.hypot(a.x + along * dx, a.y + along * dy));
  }
  return !isInside && nearest > marginM;
}
