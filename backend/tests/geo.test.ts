import { metresOutsideCity } from "../src/domain/cityBoundary";
import {
  boxAround,
  distanceM,
  distanceToEdgeM,
  isInside,
  type Ring,
} from "../src/domain/geo";

const sangli = { latitude: 16.8524, longitude: 74.5815 };

// An L shape, so that its bounding box also covers a place outside it.
const ring: Ring = [
  [0, 0],
  [0.02, 0],
  [0.02, 0.01],
  [0.01, 0.01],
  [0.01, 0.02],
  [0, 0.02],
  [0, 0],
];

test("measures a known distance", () => {
  const miraj = { latitude: 16.8187, longitude: 74.6398 };

  expect(distanceM(sangli, sangli)).toBe(0);
  expect(distanceM(sangli, miraj) / 1000).toBeCloseTo(7.25, 1);
});

test("the box holds every point on the circle", () => {
  const box = boxAround(sangli, 50);
  const north = { ...sangli, latitude: box.maxLatitude };
  const east = { ...sangli, longitude: box.maxLongitude };

  expect(distanceM(sangli, north)).toBeCloseTo(50.5, 1);
  expect(distanceM(sangli, east)).toBeCloseTo(50.5, 1);
});

test("tells inside from outside", () => {
  expect(isInside({ latitude: 0.005, longitude: 0.015 }, ring)).toBe(true);
  expect(isInside({ latitude: 0.015, longitude: 0.005 }, ring)).toBe(true);
  expect(isInside({ latitude: 0.015, longitude: 0.015 }, ring)).toBe(false);
  expect(isInside({ latitude: 0.005, longitude: -0.001 }, ring)).toBe(false);
});

test("measures the distance to an edge and to a corner", () => {
  const side = { latitude: 0.005, longitude: 0.021 };
  const corner = { latitude: -0.003, longitude: -0.004 };

  expect(distanceToEdgeM(side, ring)).toBeCloseTo(111.2, 0);
  expect(distanceToEdgeM(corner, ring)).toBeCloseTo(556, 0);
});

test("the city outline covers the three towns and not their neighbours", () => {
  expect(metresOutsideCity(sangli)).toBe(0);
  expect(metresOutsideCity({ latitude: 16.8187, longitude: 74.6398 })).toBe(0);
  expect(metresOutsideCity({ latitude: 16.8697, longitude: 74.6217 })).toBe(0);
  const jaysingpur = { latitude: 16.779, longitude: 74.5564 };
  expect(metresOutsideCity(jaysingpur)).toBeGreaterThan(3000);
});
