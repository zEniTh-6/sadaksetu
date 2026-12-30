import { checkLocation } from "../src/domain/locationCheck";

const config = { mismatchM: 100, accuracyFactor: 1.5, goodAccuracyM: 50 };
const selected = { latitude: 16.8524, longitude: 74.5815 };

function flagsAt(metres: number, accuracyM: number | null) {
  const device = {
    ...selected,
    latitude: selected.latitude + metres / 111_195,
  };
  return checkLocation(selected, device, accuracyM, config).map(
    (flag) => flag.type,
  );
}

test("no device location is neutral", () => {
  expect(checkLocation(selected, null, null, config)).toEqual([]);
  expect(checkLocation(selected, null, 10, config)).toEqual([]);
});

test.each([
  [0, 10, []],
  [100, 10, []],
  [102, 10, ["LOCATION_MISMATCH", "SUSPICIOUS"]],
  [102, 50, ["LOCATION_MISMATCH", "SUSPICIOUS"]],
  [102, 51, ["LOCATION_MISMATCH"]],
  [148, 100, []],
  [152, 100, ["LOCATION_MISMATCH"]],
  [740, 500, []],
  [800, 500, ["LOCATION_MISMATCH"]],
  [800, 10, ["LOCATION_MISMATCH", "SUSPICIOUS"]],
  [800, 2000, []],
  [99, null, []],
  [800, null, ["LOCATION_MISMATCH"]],
])("%d m apart with accuracy %s: %j", (metres, accuracy, expected) => {
  expect(flagsAt(metres, accuracy)).toEqual(expected);
});

test("the reason holds the distance and the accuracy", () => {
  const device = { latitude: 16.8524 + 800 / 111_195, longitude: 74.5815 };

  const reasons = checkLocation(selected, device, 10, config).map(
    (flag) => flag.reason,
  );

  expect(reasons).toHaveLength(2);
  for (const reason of reasons) {
    expect(reason).toMatch(/800 m.*accuracy 10 m/);
  }
});
