import { ApiError } from "../src/api/client";
import {
  chooseWard,
  findFeed,
  findPins,
  type FeedIssue,
} from "../src/api/feed";
import {
  ageOf,
  formatDistance,
  peopleText,
  placeOf,
  shareText,
  titleOf,
  updateOf,
} from "../src/home/feedTexts";
import { loadOrSaved } from "../src/lib/savedCopy";
import { PIN_IMAGES, pinKind } from "../src/map/issuePins";
import { readMapMessage, showPinsScript } from "../src/map/messages";
import { roundToList } from "../src/report/phoneLocation";
import { clearSession, saveSession } from "../src/session/session";

const NOW = new Date("2027-01-10T06:00:00.000Z");
const issue: FeedIssue = {
  id: 4,
  reference: "SMKC-000004",
  status: "ACKNOWLEDGED",
  isBeingChecked: false,
  wardNumber: 12,
  distanceM: 348,
  createdAt: "2027-01-03T19:00:00.000Z",
  resolvedAt: null,
  peopleAffected: 3,
  photos: { before: null, after: null },
  update: { type: "ACCEPTED", at: "2027-01-09T06:00:00.000Z" },
  isOwn: false,
  isSupported: false,
  canAnswer: false,
};
const session = (id: number) => ({
  user: { id, role: "CITIZEN" as const, fullName: "Asha", phone: "9876543210" },
  accessToken: "a",
  refreshToken: "r",
});
const offline = () => Promise.reject(new ApiError(0, "No signal"));

const fetchMock = jest.fn();
beforeEach(async () => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  await saveSession(session(7));
});

describe("the texts of a card", () => {
  test("come from the issue and not from a person", () => {
    // 19:00 UTC is already the next day in Sangli.
    expect(titleOf(issue)).toBe("Pothole reported on 4 January");
    expect(placeOf(issue)).toBe("Reported in Ward 12 · 350 m away");
    expect(updateOf(issue, NOW)).toEqual({
      icon: "accountBalance",
      heading: "SMKC MUNICIPAL UPDATE",
      text: "An SMKC Officer accepted this report. Yesterday",
    });
    expect(shareText(issue)).toBe(
      "Pothole reported on 4 January in Ward 12, SMKC-000004. An SMKC Officer accepted this report. See it in the SadakSetu app of SMKC.",
    );
  });

  test("leave out what is not known", () => {
    const place = { ...issue, wardNumber: null, distanceM: null };
    expect(placeOf(place)).toBe("");
    expect(placeOf({ ...place, distanceM: 1234 })).toBe("1.2 km away");
    expect(formatDistance(996)).toBe("1.0 km away");
    expect(peopleText(1)).toBe("1 person affected");
  });

  test("a disputed repair is still open", () => {
    const resolvedAt = "2027-01-09T06:00:00.000Z";
    const resolved = { ...issue, status: "RESOLVED" as const, resolvedAt };
    expect(ageOf(issue, NOW)).toBe("Open 6 days");
    expect(ageOf(resolved, NOW)).toBe("Fixed yesterday");
    expect(ageOf({ ...resolved, isBeingChecked: true }, NOW)).toBe(
      "Open 6 days",
    );
  });
});

describe("loading the lists", () => {
  const answer = (body: object) => ({
    status: 200,
    ok: true,
    json: async () => body,
  });

  test("an issue that moved to the next page is shown once", async () => {
    fetchMock
      .mockResolvedValueOnce(answer({ issues: [issue], total: 21 }))
      .mockResolvedValueOnce(
        answer({ issues: [issue, { ...issue, id: 5 }], total: 21 }),
      );
    const place = roundToList({ latitude: 16.85243, longitude: 74.58151 });

    const feed = await findFeed("near", 2, place);

    expect(feed.issues.map(({ id }) => id)).toEqual([4, 5]);
    expect(fetchMock.mock.calls[1][0]).toMatch(
      /\/feed\?tab=near&page=2&pageSize=20&lat=16.852&lng=74.582$/,
    );
  });

  test("the map asks for the visible area only", async () => {
    fetchMock.mockResolvedValue(answer({ pins: [], hasMore: false }));
    await findPins("fixed", { minLat: 1, minLng: 2, maxLat: 3, maxLng: 4 });
    expect(fetchMock.mock.calls[0][0]).toMatch(
      /\/feed\/map\?show=fixed&minLat=1&minLng=2&maxLat=3&maxLng=4$/,
    );
  });

  test("the ward is saved with PUT", async () => {
    fetchMock.mockResolvedValue(answer({ wards: [12], wardNumber: 12 }));
    await chooseWard(12);
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      method: "PUT",
      body: '{"wardNumber":12}',
    });
  });
});

describe("without signal", () => {
  test("shows the saved list and when it was loaded", async () => {
    const before = Date.now();
    expect(await loadOrSaved("near", async () => [issue])).toEqual({
      data: [issue],
      savedAt: null,
    });

    const saved = await loadOrSaved("near", offline);

    expect(saved.data).toEqual([issue]);
    expect(Date.parse(saved.savedAt!)).toBeGreaterThanOrEqual(before);
    await expect(loadOrSaved("fixed", offline)).rejects.toThrow("No signal");
  });

  test("another error is not hidden behind a saved list", async () => {
    await loadOrSaved("near", async () => [issue]);
    await expect(
      loadOrSaved("near", () => Promise.reject(new ApiError(500, "Broken"))),
    ).rejects.toThrow("Broken");
  });

  test("signing out deletes the saved lists", async () => {
    await loadOrSaved("near", async () => [issue]);
    await clearSession();
    await saveSession(session(7));
    await expect(loadOrSaved("near", offline)).rejects.toThrow("No signal");
  });

  test("a list that arrives after signing out is not saved", async () => {
    await loadOrSaved("near", async () => {
      await clearSession();
      return [issue];
    });
    await saveSession(session(7));
    await expect(loadOrSaved("near", offline)).rejects.toThrow("No signal");
  });

  test("another person on the same phone does not get the list", async () => {
    await loadOrSaved("near", async () => [issue]);
    await saveSession(session(8));
    await expect(loadOrSaved("near", offline)).rejects.toThrow("No signal");
  });
});

describe("the map", () => {
  const pin = {
    id: 4,
    latitude: 16.85,
    longitude: 74.58,
    status: "RESOLVED" as const,
    isBeingChecked: true,
  };

  test("every kind of pin has its own icon", () => {
    const shapes = Object.values(PIN_IMAGES).map(
      ({ svg }) => svg.match(/<path [^>]*d="([^"]+)"\/><\/svg><\/svg>/)![1],
    );
    expect(new Set(shapes).size).toBe(5);
    expect(pinKind(pin)).toBe("CHECKED_AGAIN");
    expect(showPinsScript([pin], 4)).toBe(
      'window.showPins([{"id":4,"latitude":16.85,"longitude":74.58,"kind":"CHECKED_AGAIN"}], 4); true;',
    );
  });

  test("reads the tapped issue and the visible area", () => {
    expect(readMapMessage('{"type":"issue","id":4}')).toEqual({
      type: "issue",
      id: 4,
    });
    expect(readMapMessage('{"type":"issue","id":"4"}')).toBeUndefined();
    expect(
      readMapMessage(
        '{"type":"area","minLat":-95,"minLng":-400,"maxLat":16.9,"maxLng":74.7}',
      ),
    ).toEqual({
      type: "area",
      minLat: -90,
      minLng: -180,
      maxLat: 16.9,
      maxLng: 74.7,
    });
    expect(readMapMessage('{"type":"area","minLat":1}')).toBeUndefined();
  });
});
