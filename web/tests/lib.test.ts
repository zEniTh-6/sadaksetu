import { formatAge, formatDateTime, formatSupport } from "@/lib/format";
import { readPage } from "@/lib/page";
import { apiUrl, sessionIdleMinutes } from "@/server/config";

test("reads the address of the backend", () => {
  expect(apiUrl({ API_URL: "https://api.test/v1/" })).toBe(
    "https://api.test/v1",
  );
  for (const API_URL of [undefined, "", "backend:3000", "file:///etc"]) {
    expect(() => apiUrl({ API_URL })).toThrow(/API_URL/);
  }
});

test("reads the time without activity", () => {
  expect(sessionIdleMinutes({})).toBe(30);
  expect(sessionIdleMinutes({ SESSION_IDLE_MINUTES: "10" })).toBe(10);
  for (const SESSION_IDLE_MINUTES of ["0", "-1", "1.5", "never"]) {
    expect(() => sessionIdleMinutes({ SESSION_IDLE_MINUTES })).toThrow();
  }
});

test("shows times in India, and how long ago they were", () => {
  const time = "2027-01-04T20:00:00Z";
  const later = (minutes: number) => Date.parse(time) + minutes * 60_000;

  expect(formatDateTime(time)).toMatch(/5 Jan 2027.*1:30/);
  expect(formatAge(time, later(0))).toBe("Just now");
  expect(formatAge(time, later(1))).toBe("1 minute ago");
  expect(formatAge(time, later(125))).toBe("2 hours ago");
  expect(formatAge(time, later(3 * 24 * 60))).toBe("3 days ago");
});

test("describes the support", () => {
  const support = (distinctSupporters: number, last: string) => ({
    distinctSupporters,
    firstSupportAt: "2027-01-01T10:00:00Z",
    lastSupportAt: last,
  });

  expect(
    formatSupport({
      distinctSupporters: 0,
      firstSupportAt: null,
      lastSupportAt: null,
    }),
  ).toBe("Nobody else yet");
  expect(formatSupport(support(1, "2027-01-01T10:00:00Z"))).toBe("1 person");
  expect(formatSupport(support(4, "2027-01-07T11:00:00Z"))).toBe(
    "4 people over 6 days",
  );
});

test("falls back to the first page", () => {
  expect(readPage("3")).toBe(3);
  for (const value of [undefined, "0", "-1", "x", ["1", "2"], "1e9"]) {
    expect(readPage(value)).toBe(1);
  }
});
