import { withTransaction } from "../db/pool";
import { findIssuePlaces, setIssueWard } from "../db/wards";
import { findWard } from "../domain/wards";

// Runs when the API starts, so that the issues follow a new ward file.
export function updateIssueWards(): Promise<number> {
  return withTransaction(async (connection) => {
    let updated = 0;
    for (const issue of await findIssuePlaces(connection)) {
      const wardNumber = findWard(issue);
      if (wardNumber !== issue.wardNumber) {
        await setIssueWard(connection, issue.id, wardNumber);
        updated++;
      }
    }
    return updated;
  });
}
