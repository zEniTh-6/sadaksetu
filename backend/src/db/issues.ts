import oracledb, { type Connection } from "oracledb";
import type { Box } from "../domain/geo";
import type { IssueStatus } from "../domain/issueStatus";
import { query, queryOn } from "./pool";
import type { User } from "./users";

export interface Closure {
  type: "REJECTED" | "DUPLICATE";
  reason: string;
  closedAt: Date;
}

export interface Issue {
  id: number;
  reporterId: number;
  status: IssueStatus;
  description: string;
  latitude: number;
  longitude: number;
  closure: Closure | null;
  supportCount: number;
  createdAt: Date;
}

export interface NewIssue {
  reporterId: number;
  status: IssueStatus;
  description: string;
  latitude: number;
  longitude: number;
}

export interface StatusChange {
  status: IssueStatus;
  reason: string | null;
  changedAt: Date;
}

interface IssueRow {
  ID: number;
  REPORTER_ID: number;
  STATUS: IssueStatus;
  DESCRIPTION: string;
  LATITUDE: number;
  LONGITUDE: number;
  CLOSURE_TYPE: Closure["type"] | null;
  CLOSURE_REASON: string | null;
  CLOSED_AT: Date | null;
  SUPPORT_COUNT: number;
  CREATED_AT: Date;
}

const SELECT_ISSUE = `
  SELECT i.id, i.reporter_id, i.status, i.description, i.latitude, i.longitude,
         i.closure_type, i.closure_reason, i.closed_at, i.created_at,
         (SELECT COUNT(*) FROM issue_supports s WHERE s.issue_id = i.id)
           AS support_count
  FROM issues i`;

function toIssue(row: IssueRow): Issue {
  return {
    id: row.ID,
    reporterId: row.REPORTER_ID,
    status: row.STATUS,
    description: row.DESCRIPTION,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    closure: row.CLOSURE_TYPE && {
      type: row.CLOSURE_TYPE,
      reason: row.CLOSURE_REASON!,
      closedAt: row.CLOSED_AT!,
    },
    supportCount: row.SUPPORT_COUNT,
    createdAt: row.CREATED_AT,
  };
}

export async function findIssue(id: number): Promise<Issue | undefined> {
  const [row] = await query<IssueRow>(`${SELECT_ISSUE} WHERE i.id = :id`, {
    id,
  });
  return row && toIssue(row);
}

export async function findIssuesByReporter(
  reporterId: number,
): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE i.reporter_id = :reporter_id
     ORDER BY i.created_at DESC, i.id DESC`,
    { reporter_id: reporterId },
  );
  return rows.map(toIssue);
}

export async function findActiveIssuesInBox(box: Box): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE}
     WHERE i.latitude BETWEEN :min_latitude AND :max_latitude
       AND i.longitude BETWEEN :min_longitude AND :max_longitude
       AND i.status IN ('REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS')
       AND i.closure_type IS NULL`,
    {
      min_latitude: box.minLatitude,
      max_latitude: box.maxLatitude,
      min_longitude: box.minLongitude,
      max_longitude: box.maxLongitude,
    },
  );
  return rows.map(toIssue);
}

export async function countReportsInLastHour(
  connection: Connection,
  reporterId: number,
): Promise<number> {
  const [row] = await queryOn<{ REPORTS: number }>(
    connection,
    `SELECT COUNT(*) AS reports FROM issues
     WHERE reporter_id = :reporter_id
       AND created_at > SYSTIMESTAMP - INTERVAL '1' HOUR`,
    { reporter_id: reporterId },
  );
  return row.REPORTS;
}

export async function insertIssue(
  connection: Connection,
  issue: NewIssue,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issues (reporter_id, status, description, latitude, longitude,
                         repair_round, created_at)
     VALUES (:reporter_id, :status, :description, :latitude, :longitude,
             1, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      reporter_id: issue.reporterId,
      status: issue.status,
      description: issue.description,
      latitude: issue.latitude,
      longitude: issue.longitude,
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function insertFirstStatus(
  connection: Connection,
  issueId: number,
  status: IssueStatus,
  actor: User,
): Promise<void> {
  await connection.execute(
    `INSERT INTO issue_status_history (issue_id, to_status, actor_id,
                                       actor_role, created_at)
     VALUES (:issue_id, :to_status, :actor_id,
             :actor_role, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      issue_id: issueId,
      to_status: status,
      actor_id: actor.id,
      actor_role: actor.role,
    },
  );
}

export async function findStatusChanges(
  issueId: number,
): Promise<StatusChange[]> {
  const rows = await query<{
    TO_STATUS: IssueStatus;
    REASON: string | null;
    CREATED_AT: Date;
  }>(
    `SELECT to_status, reason, created_at FROM issue_status_history
     WHERE issue_id = :issue_id ORDER BY created_at, id`,
    { issue_id: issueId },
  );
  return rows.map((row) => ({
    status: row.TO_STATUS,
    reason: row.REASON,
    changedAt: row.CREATED_AT,
  }));
}
