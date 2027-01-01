import {
  canCompareText,
  photoDifference,
  rankDuplicates,
} from "../src/domain/duplicates";

const config = { textFrom: 0.6, photoBits: 10, minTextLength: 15 };
const near = (
  id: number,
  distanceM: number,
  textSimilarity: number | null = null,
  difference: number | null = null,
) => ({ id, distanceM, textSimilarity, photoDifference: difference });

test.each([
  ["Deep pothole near the school gate", true],
  ["बस स्टँडजवळ रस्त्यावर मोठा खड्डा आहे", true],
  ["स्कूल के सामने सड़क पर गहरा गड्ढा है", true],
  ["pothole", false],
  ["   खड्डा        ", false],
  ["Shalejavalchya rastyavar motha khadda ahe", false],
  ["KHADDA near the school gate", false],
])("whether %s can be compared: %s", (text, expected) => {
  expect(canCompareText(text, config)).toBe(expected);
});

test("counts the bits that differ between two photos", () => {
  expect(photoDifference("00000000000000ff", "000000000000000f")).toBe(4);
  expect(photoDifference("ffffffffffffffff", "0000000000000000")).toBe(64);
  expect(photoDifference(null, "0000000000000000")).toBeNull();
  expect(photoDifference("0000000000000000", undefined)).toBeNull();
});

test("similar photos come first, then similar texts, then the nearest", () => {
  const { suggested, others } = rankDuplicates(
    [
      near(1, 5),
      near(2, 3),
      near(3, 40, 0.7),
      near(4, 30, 0.9),
      near(5, 45, 0.1, 10),
      near(6, 2, 0.59, 11),
    ],
    config,
  );

  expect(suggested.map(({ id }) => id)).toEqual([5, 4, 3, 2, 1]);
  expect(suggested[0].isPhotoSimilar).toBe(true);
  expect(others.map(({ id }) => id)).toEqual([6]);
});
