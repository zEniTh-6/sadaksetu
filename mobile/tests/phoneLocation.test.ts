import * as Location from "expo-location";
import {
  findLastPlace,
  findPhoneLocation,
  PATIENT_WAIT_MS,
} from "../src/report/phoneLocation";

jest.mock("expo-location", () => ({
  Accuracy: { High: 4, Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getLastKnownPositionAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
}));

const phone = jest.mocked(Location);
const at = (latitude: number) =>
  ({
    coords: { latitude, longitude: 74.5815, accuracy: 12 },
  }) as Location.LocationObject;

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  phone.requestForegroundPermissionsAsync.mockResolvedValue({
    granted: true,
  } as Location.LocationPermissionResponse);
  phone.getLastKnownPositionAsync.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

const found = {
  state: "found",
  latitude: 16.85,
  longitude: 74.5815,
  accuracyM: 12,
};

test("uses a place that the phone found within the last minute", async () => {
  phone.getLastKnownPositionAsync.mockResolvedValue(at(16.85));

  expect(await findPhoneLocation()).toEqual(found);

  expect(phone.getLastKnownPositionAsync).toHaveBeenCalledWith({
    maxAge: 60_000,
    requiredAccuracy: 50,
  });
  expect(phone.getCurrentPositionAsync).not.toHaveBeenCalled();
});

test("waits a minute for the satellites when reporting", async () => {
  phone.getCurrentPositionAsync.mockImplementation(
    () => new Promise((done) => setTimeout(() => done(at(16.85)), 45_000)),
  );

  const patient = findPhoneLocation(PATIENT_WAIT_MS);
  const short = findPhoneLocation();
  await jest.advanceTimersByTimeAsync(60_000);

  expect(await patient).toEqual(found);
  expect(await short).toEqual({ state: "unavailable" });
});

test("an older place only moves the map", async () => {
  phone.getLastKnownPositionAsync.mockImplementation(async (options) =>
    options!.maxAge! > 60_000 ? at(16.9) : null,
  );
  phone.getCurrentPositionAsync.mockRejectedValue(new Error("Location is off"));

  expect(await findLastPlace()).toMatchObject({ latitude: 16.9 });
  expect(await findPhoneLocation()).toEqual({ state: "unavailable" });
});
