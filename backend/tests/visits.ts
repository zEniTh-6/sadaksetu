import { randomUUID } from "node:crypto";
import { query } from "../src/db/pool";

// The request of an Admin that a new visit answers now.
export async function revisitFields(
  submissionId: number,
): Promise<{ revisit_id?: number }> {
  const [row] = await query<{ ID: number | null }>(
    `SELECT MAX(id) KEEP (DENSE_RANK LAST ORDER BY revisit_asked_at) AS id
     FROM site_inspections
     WHERE submission_id = :id AND revisit_asked_at IS NOT NULL`,
    { id: submissionId },
  );
  return row.ID === null ? {} : { revisit_id: row.ID };
}

// Where and how the app sends the finding of a visit.
export async function findingOf(
  visitId: number,
): Promise<{ path: string; ids: object }> {
  const [row] = await query<{
    SUBMISSION_ID: number;
    REVISIT_OF: number | null;
  }>("SELECT submission_id, revisit_of FROM site_inspections WHERE id = :id", {
    id: visitId,
  });
  return {
    path: `/officer/submissions/${row.SUBMISSION_ID}/finding`,
    ids: { clientRequestId: randomUUID(), revisitId: row.REVISIT_OF },
  };
}
