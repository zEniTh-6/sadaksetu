export interface DuplicateConfig {
  // Descriptions at least this similar, from 0 to 1, may be the same problem.
  textFrom: number;
  // Photos that differ in at most this many of the 64 bits look the same.
  photoBits: number;
  // Shorter descriptions, such as "pothole", fit almost any report.
  minTextLength: number;
}

export interface DuplicateSignals {
  distanceM: number;
  // Null when the descriptions were not compared, or cannot be.
  textSimilarity: number | null;
  // How many bits of the photo fingerprints differ.
  photoDifference: number | null;
}

// Marathi and Hindi words for roads and potholes in English letters. The text
// model does not understand them. None of them is an English word.
const ROMANISED_WORDS = new Set([
  "khadda",
  "khadde",
  "khaddyat",
  "khaddyamule",
  "khadyat",
  "gaddha",
  "gaddhe",
  "gadda",
  "gadde",
  "rasta",
  "raste",
  "rastya",
  "rastyavar",
  "rastyat",
  "rastyachya",
  "sadak",
  "motha",
  "mothe",
  "mothi",
  "khup",
  "khoop",
  "ahe",
  "aahe",
  "ahet",
  "aahet",
  "jhala",
  "jhale",
  "zala",
  "zale",
  "javal",
  "samor",
  "shejari",
  "gadya",
  "panyane",
  "bahut",
  "hai",
  "hain",
  "yahan",
  "ithe",
  "lavkar",
]);

// Whether the similarity of this description to another one means anything.
export function canCompareText(
  text: string,
  { minTextLength }: DuplicateConfig,
): boolean {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  return (
    text.trim().length >= minTextLength &&
    !words.some((word) => ROMANISED_WORDS.has(word))
  );
}

// Each hash is 16 hexadecimal digits.
export function photoDifference(
  one: string | null | undefined,
  other: string | null | undefined,
): number | null {
  if (!one || !other) {
    return null;
  }
  let bits = BigInt(`0x${one}`) ^ BigInt(`0x${other}`);
  let count = 0;
  for (; bits > 0n; bits >>= 1n) {
    count += Number(bits & 1n);
  }
  return count;
}

// Only different descriptions rule a nearby issue out. Without a comparison it
// stays a candidate, ranked by its photo and distance.
export function rankDuplicates<T extends DuplicateSignals>(
  nearby: T[],
  config: DuplicateConfig,
): { suggested: (T & { isPhotoSimilar: boolean })[]; others: T[] } {
  const marked = nearby.map((issue) => ({
    ...issue,
    isPhotoSimilar:
      issue.photoDifference !== null &&
      issue.photoDifference <= config.photoBits,
  }));
  const isSuggested = (issue: (typeof marked)[number]) =>
    issue.isPhotoSimilar ||
    issue.textSimilarity === null ||
    issue.textSimilarity >= config.textFrom;
  return {
    suggested: marked
      .filter(isSuggested)
      .sort(
        (a, b) =>
          Number(b.isPhotoSimilar) - Number(a.isPhotoSimilar) ||
          (b.textSimilarity ?? 0) - (a.textSimilarity ?? 0) ||
          a.distanceM - b.distanceM,
      ),
    others: marked
      .filter((issue) => !isSuggested(issue))
      .sort((a, b) => a.distanceM - b.distanceM),
  };
}
