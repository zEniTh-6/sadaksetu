import { findActiveIssuesInBox, type Issue } from "../db/issues";
import { boxAround, distanceM, type Location } from "../domain/geo";

export async function findActiveIssuesNear(
  from: Location,
  radiusM: number,
): Promise<Issue[]> {
  const inBox = await findActiveIssuesInBox(boxAround(from, radiusM));
  return inBox
    .filter((issue) => distanceM(from, issue) <= radiusM)
    .sort((a, b) => distanceM(from, a) - distanceM(from, b));
}
