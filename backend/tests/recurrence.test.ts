import {
  findRecurrence,
  repairsBefore,
  type ApprovedRepairNear,
} from "../src/domain/recurrence";

const DAY = 24 * 60 * 60 * 1000;
const PLACE = { latitude: 16.8524, longitude: 74.5815 };
const SENT = new Date("2027-01-04T10:00:00Z");
const report = { id: 9, createdAt: SENT, ...PLACE };
const config = { radiusM: 50, windowDays: 90 };
const METRES_PER_DEGREE = 111_195;

const repair = (
  daysBefore: number,
  {
    metres = 20,
    ...more
  }: Partial<ApprovedRepairNear> & { metres?: number } = {},
): ApprovedRepairNear => ({
  issueId: 1,
  latitude: PLACE.latitude + metres / METRES_PER_DEGREE,
  longitude: PLACE.longitude,
  approvedAt: new Date(SENT.getTime() - daysBefore * DAY),
  contractor: "Krishna Roadworks",
  isResolved: true,
  ...more,
});

test.each([
  ["60 days before", repair(60), true],
  ["exactly 90 days before", repair(90), true],
  ["120 days before", repair(120), false],
  ["after the report", repair(-1), false],
  ["60 m away", repair(60, { metres: 60 }), false],
  ["reopened since", repair(60, { isResolved: false }), false],
  ["of the same issue", repair(60, { issueId: 9 }), false],
])("a repair %s: %s", (_case, earlier, isFound) => {
  expect(findRecurrence(report, [earlier], config) !== undefined).toBe(isFound);
});

test("takes the latest repair and counts all of them", () => {
  const repairs = [
    repair(200, { issueId: 2 }),
    repair(70, { issueId: 3 }),
    repair(40, { issueId: 4 }),
    repair(10, { issueId: 5, metres: 80 }),
  ];

  expect(findRecurrence(report, repairs, config)).toMatchObject({
    issueId: 4,
    contractor: "Krishna Roadworks",
  });
  expect(repairsBefore(report, repairs, config)).toHaveLength(3);
});

test("the radius is a setting of its own", () => {
  const wide = { ...config, radiusM: 100 };
  const far = repair(60, { metres: 80 });
  expect(findRecurrence(report, [far], config)).toBeUndefined();
  expect(findRecurrence(report, [far], wide)).toBeDefined();
});
