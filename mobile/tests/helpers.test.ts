import { findApiUrl } from "../src/config";
import { formatDateTime, formatDay } from "../src/lib/dates";
import { readMapMessage } from "../src/map/messages";
import {
  cleanPhone,
  nameProblem,
  passwordProblem,
  phoneProblem,
} from "../src/session/fields";

test("finds the API on the computer that Expo runs on", () => {
  expect(findApiUrl(undefined, "192.168.1.20:8081")).toBe(
    "http://192.168.1.20:3000",
  );
});

test("prefers the API address from the settings", () => {
  expect(findApiUrl("https://api.test/", "192.168.1.20:8081")).toBe(
    "https://api.test",
  );
});

test("says what to set when there is no API address", () => {
  expect(() => findApiUrl(undefined, undefined)).toThrow(/API_URL/);
});

test.each([
  ["98765 43210", "9876543210"],
  ["+91 98765 43210", "9876543210"],
  ["09876543210", "9876543210"],
  ["9198765432", "9198765432"],
])("reads the number %s", (typed, phone) => {
  expect(cleanPhone(typed)).toBe(phone);
});

test("checks the fields like the API does", () => {
  expect(phoneProblem("9876543210")).toBeUndefined();
  expect(phoneProblem("1234567890")).toBeDefined();
  expect(nameProblem(" A ")).toBeDefined();
  expect(passwordProblem("road1234")).toBeUndefined();
  expect(passwordProblem("roadroad")).toMatch(/digit/);
  expect(passwordProblem("road1")).toMatch(/8 characters/);
  expect(passwordProblem(`1${"ख".repeat(24)}`)).toMatch(/shorter/);
});

test("shows times as in Sangli", () => {
  expect(formatDateTime("2027-01-05T20:00:00Z")).toMatch(/6 Jan 2027.*1:30/);
});

test.each([
  ["2027-01-05T19:00:00Z", /^Today, 12:30/],
  ["2027-01-05T18:00:00Z", /^Yesterday$/],
  ["2027-01-03T06:00:00Z", /^3 days ago$/],
  ["2026-12-01T06:00:00Z", /^1 Dec 2026$/],
])("describes the day of %s", (iso, text) => {
  expect(formatDay(iso, new Date("2027-01-06T06:00:00Z"))).toMatch(text);
});

test("reads only the messages of our own map", () => {
  expect(
    readMapMessage('{"type":"pin","latitude":16.85241239,"longitude":74.5}'),
  ).toEqual({ type: "pin", latitude: 16.852412, longitude: 74.5 });
  expect(readMapMessage('{"type":"pin","latitude":"x"}')).toBeUndefined();
  expect(readMapMessage("hello")).toBeUndefined();
});
