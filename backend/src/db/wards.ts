import type { Connection } from "oracledb";
import type { Location } from "../domain/geo";
import { query, queryOn } from "./pool";

export interface IssuePlace extends Location {
  id: number;
  wardNumber: number | null;
}

export async function findIssuePlaces(
  connection: Connection,
): Promise<IssuePlace[]> {
  const rows = await queryOn<{
    ID: number;
    LATITUDE: number;
    LONGITUDE: number;
    WARD_NUMBER: number | null;
  }>(connection, "SELECT id, latitude, longitude, ward_number FROM issues", {});
  return rows.map((row) => ({
    id: row.ID,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    wardNumber: row.WARD_NUMBER,
  }));
}

export async function setIssueWard(
  connection: Connection,
  issueId: number,
  wardNumber: number | null,
): Promise<void> {
  await connection.execute(
    "UPDATE issues SET ward_number = :ward_number WHERE id = :id",
    { id: issueId, ward_number: wardNumber },
  );
}

export async function findUserWard(userId: number): Promise<number | null> {
  const [row] = await query<{ WARD_NUMBER: number | null }>(
    "SELECT ward_number FROM users WHERE id = :id",
    { id: userId },
  );
  return row?.WARD_NUMBER ?? null;
}

export async function setUserWard(
  connection: Connection,
  userId: number,
  wardNumber: number,
): Promise<void> {
  await connection.execute(
    "UPDATE users SET ward_number = :ward_number WHERE id = :id",
    { id: userId, ward_number: wardNumber },
  );
}
