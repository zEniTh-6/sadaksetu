import {
  suggestPriority,
  type PriorityConfig,
  type PriorityEvidence,
} from "../src/domain/priority";
import {
  findSensitivePlace,
  parsePlaces,
  type SensitivePlace,
} from "../src/domain/sensitivePlaces";
import { loadTestConfig } from "./testDatabase";

const config = loadTestConfig().priority;

const school: SensitivePlace = {
  name: "School",
  type: "SCHOOL",
  distanceM: 80,
  isPlaceholder: false,
};

function suggest(
  evidence: Partial<PriorityEvidence> = {},
  changes: Partial<PriorityConfig> = {},
) {
  return suggestPriority(
    {
      aiRisk: null,
      support: { people: 1, newAccounts: 0, spreadDays: 0 },
      sensitivePlace: null,
      isRecurring: false,
      ...evidence,
    },
    { ...config, ...changes },
  );
}

function factor(suggestion: ReturnType<typeof suggest>, type: string) {
  return suggestion.factors.find((found) => found.type === type)!;
}

describe("suggestPriority", () => {
  test.each<Partial<PriorityEvidence>>([
    {},
    { aiRisk: 0.333, isRecurring: true },
    { support: { people: 7, newAccounts: 3, spreadDays: 2.77 } },
    {
      aiRisk: 1,
      support: { people: 90, newAccounts: 1, spreadDays: 40 },
      sensitivePlace: school,
      isRecurring: true,
    },
  ])("the points of the factors add up to the score: %j", (evidence) => {
    const { factors, score } = suggest(evidence);

    expect(factors.map(({ type }) => type)).toEqual([
      "AI_RISK",
      "SUPPORTERS",
      "TIME_SPREAD",
      "SENSITIVE_PLACE",
      "RECURRING",
    ]);
    const sum = factors.reduce((total, { points }) => total + points, 0);
    expect(sum).toBeCloseTo(score, 5);
    for (const { points, maxPoints } of factors) {
      expect(points).toBeGreaterThanOrEqual(0);
      expect(points).toBeLessThanOrEqual(maxPoints);
    }
  });

  test("says that the AI risk is missing", () => {
    const without = suggest();
    expect(without.isWithoutAiRisk).toBe(true);
    expect(factor(without, "AI_RISK")).toMatchObject({
      value: null,
      points: 0,
      maxPoints: 50,
    });
    expect(suggest({ aiRisk: 0 }).isWithoutAiRisk).toBe(false);
  });

  test("the highest AI risk suggests HIGH on its own", () => {
    const support = { people: 0, newAccounts: 0, spreadDays: 0 };

    expect(suggest({ aiRisk: 1, support })).toMatchObject({
      priority: "HIGH",
      score: 50,
    });
    expect(suggest({ aiRisk: 0.99, support }).priority).toBe("NORMAL");
  });

  test("200 supports from new accounts show low diversity and add little", () => {
    const suggestion = suggest({
      support: { people: 200, newAccounts: 200, spreadDays: 0 },
    });

    expect(factor(suggestion, "SUPPORTERS")).toMatchObject({
      value: {
        people: 200,
        newAccounts: 200,
        counted: 5,
        isLowDiversity: true,
      },
      points: 6.3,
    });
    expect(suggestion.priority).toBe("LOW");
  });

  test("support alone never suggests HIGH", () => {
    const suggestion = suggest({
      support: { people: 5000, newAccounts: 0, spreadDays: 365 },
    });

    expect(suggestion).toMatchObject({ priority: "NORMAL", score: 40 });
    expect(factor(suggestion, "SUPPORTERS")).toMatchObject({
      value: { isLowDiversity: false },
    });
  });

  test("a sensitive place and a recurrence together suggest HIGH", () => {
    const support = { people: 0, newAccounts: 0, spreadDays: 0 };

    expect(suggest({ support, sensitivePlace: school }).priority).toBe(
      "NORMAL",
    );
    expect(suggest({ support, isRecurring: true }).priority).toBe("NORMAL");
    expect(
      suggest({ support, sensitivePlace: school, isRecurring: true }).priority,
    ).toBe("HIGH");
  });

  test("raises the suggestion to the minimum near a sensitive place only", () => {
    const minimum = { sensitiveMinimum: "HIGH" as const };

    expect(suggest({ sensitivePlace: school }, minimum)).toMatchObject({
      priority: "HIGH",
      score: 31.3,
      isRaisedToMinimum: true,
    });
    expect(suggest({}, minimum)).toMatchObject({
      priority: "LOW",
      isRaisedToMinimum: false,
    });
    expect(
      suggest(
        { aiRisk: 1, sensitivePlace: school },
        { sensitiveMinimum: "LOW" },
      ),
    ).toMatchObject({ priority: "HIGH", isRaisedToMinimum: false });
  });

  test("says when the place is a placeholder", () => {
    const placeholder = { ...school, isPlaceholder: true };

    expect(suggest({ sensitivePlace: placeholder }).usesPlaceholder).toBe(true);
    expect(suggest({ sensitivePlace: school }).usesPlaceholder).toBe(false);
  });
});

describe("findSensitivePlace", () => {
  const places = parsePlaces(
    JSON.stringify({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { name: "School", type: "SCHOOL" },
          geometry: { type: "Point", coordinates: [74.58, 16.85] },
        },
        {
          type: "Feature",
          properties: { name: "Road", type: "MAJOR_ROAD", placeholder: true },
          geometry: {
            type: "LineString",
            coordinates: [
              [74.59, 16.84],
              [74.59, 16.86],
            ],
          },
        },
      ],
    }),
  );
  const near = (latitude: number, longitude: number, radiusM = 150) =>
    findSensitivePlace({ latitude, longitude }, radiusM, places);

  test("finds a school, and a road between its points", () => {
    expect(near(16.8509, 74.58)).toEqual({
      name: "School",
      type: "SCHOOL",
      distanceM: 100,
      isPlaceholder: false,
    });
    expect(near(16.85, 74.591)).toMatchObject({
      name: "Road",
      distanceM: 106,
      isPlaceholder: true,
    });
  });

  test("finds nothing outside the radius and the nearest of several", () => {
    expect(near(16.8509, 74.58, 99)).toBeNull();
    expect(near(16.85, 74.584, 2000)?.name).toBe("School");
    expect(near(16.85, 74.586, 2000)?.name).toBe("Road");
  });

  test("refuses a file with an unknown type or swapped coordinates", () => {
    const file = (type: string, coordinates: number[]) =>
      JSON.stringify({
        features: [
          {
            properties: { name: "X", type },
            geometry: { type: "Point", coordinates },
          },
        ],
      });

    expect(() => parsePlaces(file("TEMPLE", [74.58, 16.85]))).toThrow(/type/);
    expect(() => parsePlaces(file("SCHOOL", [16.85, 174.58]))).toThrow(
      /coordinates/,
    );
  });
});
