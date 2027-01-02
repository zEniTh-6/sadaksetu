import oracledb, { type BindParameter, type Connection } from "oracledb";
import type { Box, Location } from "../domain/geo";
import type { IssueStatus } from "../domain/issueStatus";
import type { Priority } from "../domain/priority";
import type { TextState, VoiceLanguage } from "../domain/recordings";
import { idList, query, queryOn } from "./pool";
import { NEEDS_AFTER_PHOTO } from "./publicPhotos";
import type { User } from "./users";

export interface Closure {
  type: "REJECTED" | "DUPLICATE" | "WITHDRAWN";
  reason: string;
  closedAt: Date;
}

export interface Voice {
  language: VoiceLanguage;
  textState: TextState;
  // False after the recording was deleted.
  isKept: boolean;
}

export interface Issue {
  id: number;
  reporterId: number;
  status: IssueStatus;
  priority: Priority | null;
  // Null while a voice message has no text. See domain/recordings.ts.
  description: string | null;
  voice: Voice | null;
  latitude: number;
  longitude: number;
  closure: Closure | null;
  repairRound: number;
  // Until when citizens can say if the repair is good. Null unless RESOLVED.
  feedbackUntil: Date | null;
  // RESOLVED, but a citizen said that it is not fixed.
  isBeingChecked: boolean;
  wardNumber: number | null;
  supportCount: number;
  createdAt: Date;
  statusChangedAt: Date;
}

export interface NewIssue {
  reporterId: number;
  status: IssueStatus;
  description?: string;
  latitude: number;
  longitude: number;
  wardNumber?: number | null;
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
  PRIORITY: Priority | null;
  DESCRIPTION: string | null;
  VOICE_LANGUAGE: VoiceLanguage | null;
  VOICE_TEXT_STATE: TextState | null;
  IS_VOICE_KEPT: number;
  LATITUDE: number;
  LONGITUDE: number;
  CLOSURE_TYPE: Closure["type"] | null;
  CLOSURE_REASON: string | null;
  CLOSED_AT: Date | null;
  REPAIR_ROUND: number;
  FEEDBACK_UNTIL: Date | null;
  IS_BEING_CHECKED: number;
  WARD_NUMBER: number | null;
  SUPPORT_COUNT: number;
  CREATED_AT: Date;
  STATUS_CHANGED_AT: Date;
}

const IS_BEING_CHECKED = `i.status = 'RESOLVED' AND EXISTS (
  SELECT 1 FROM disputes d WHERE d.issue_id = i.id AND d.decided_at IS NULL)`;

const SELECT_ISSUE = `
  SELECT i.id, i.reporter_id, i.status, i.priority, i.description,
         i.latitude, i.longitude, i.closure_type, i.closure_reason, i.closed_at, i.repair_round,
         i.feedback_until, i.created_at, i.ward_number,
         CASE WHEN ${IS_BEING_CHECKED} THEN 1 ELSE 0 END AS is_being_checked,
         (SELECT r.language FROM issue_recordings r WHERE r.issue_id = i.id)
           AS voice_language,
         (SELECT r.text_state FROM issue_recordings r WHERE r.issue_id = i.id)
           AS voice_text_state,
         (SELECT COUNT(*) FROM issue_recordings r
          WHERE r.issue_id = i.id AND r.content IS NOT NULL) AS is_voice_kept,
         (SELECT COUNT(*) FROM issue_supports s WHERE s.issue_id = i.id)
           AS support_count,
         (SELECT MAX(h.created_at) FROM issue_status_history h
          WHERE h.issue_id = i.id) AS status_changed_at
  FROM issues i`;

function toIssue(row: IssueRow): Issue {
  return {
    id: row.ID,
    reporterId: row.REPORTER_ID,
    status: row.STATUS,
    priority: row.PRIORITY,
    description: row.DESCRIPTION,
    voice: row.VOICE_LANGUAGE && {
      language: row.VOICE_LANGUAGE,
      textState: row.VOICE_TEXT_STATE!,
      isKept: row.IS_VOICE_KEPT === 1,
    },
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    closure: row.CLOSURE_TYPE && {
      type: row.CLOSURE_TYPE,
      reason: row.CLOSURE_REASON!,
      closedAt: row.CLOSED_AT!,
    },
    repairRound: row.REPAIR_ROUND,
    feedbackUntil: row.FEEDBACK_UNTIL,
    isBeingChecked: row.IS_BEING_CHECKED === 1,
    wardNumber: row.WARD_NUMBER,
    supportCount: row.SUPPORT_COUNT,
    createdAt: row.CREATED_AT,
    statusChangedAt: row.STATUS_CHANGED_AT,
  };
}

export async function findIssue(id: number): Promise<Issue | undefined> {
  const [row] = await query<IssueRow>(`${SELECT_ISSUE} WHERE i.id = :id`, {
    id,
  });
  return row && toIssue(row);
}

export async function lockIssue(
  connection: Connection,
  id: number,
): Promise<Issue | undefined> {
  const [row] = await queryOn<IssueRow>(
    connection,
    `${SELECT_ISSUE} WHERE i.id = :id FOR UPDATE`,
    { id },
  );
  return row && toIssue(row);
}

export async function findIssuesWithWaitingRepair(
  connection: Connection,
): Promise<Issue[]> {
  const rows = await queryOn<IssueRow>(
    connection,
    `${SELECT_ISSUE} WHERE EXISTS (
       SELECT 1 FROM repair_submissions s
       WHERE s.issue_id = i.id AND s.state = 'SUBMITTED')`,
    {},
  );
  return rows.map(toIssue);
}

export async function findIssuesByIds(
  connection: Connection,
  issueIds: number[],
): Promise<Map<number, Issue>> {
  const issues = new Map<number, Issue>();
  // Oracle allows 1000 values in one IN list.
  for (let start = 0; start < issueIds.length; start += 1000) {
    const ids = idList(issueIds.slice(start, start + 1000));
    const rows = await queryOn<IssueRow>(
      connection,
      `${SELECT_ISSUE} WHERE i.id IN (${ids.sql})`,
      ids.binds,
    );
    rows.forEach((row) => issues.set(row.ID, toIssue(row)));
  }
  return issues;
}

const IN_REVIEW = "i.status = 'REPORTED' AND i.closure_type IS NULL";

export async function findReviewQueue(
  offset: number,
  limit: number,
): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE ${IN_REVIEW}
     ORDER BY i.created_at, i.id
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { first: offset, page_size: limit },
  );
  return rows.map(toIssue);
}

export async function countReviewQueue(): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM issues i WHERE ${IN_REVIEW}`,
  );
  return row.TOTAL;
}

const NEEDS_PRIORITY = "i.status = 'ACKNOWLEDGED' AND i.closure_type IS NULL";

// Issues without a priority come first.
export async function findIssuesToPrioritise(
  offset: number,
  limit: number,
): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE ${NEEDS_PRIORITY}
     ORDER BY CASE WHEN i.priority IS NULL THEN 0 ELSE 1 END, i.created_at, i.id
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { first: offset, page_size: limit },
  );
  return rows.map(toIssue);
}

export async function countIssuesToPrioritise(): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM issues i WHERE ${NEEDS_PRIORITY}`,
  );
  return row.TOTAL;
}

const IS_ASSIGNED = `EXISTS (SELECT 1 FROM assignments a
                             WHERE a.issue_id = i.id AND a.ended_at IS NULL)`;

// Work that has started stays in the list, because it can be reassigned.
const TO_ASSIGN = `i.closure_type IS NULL AND i.priority IS NOT NULL
  AND (i.status = 'ACKNOWLEDGED'
       OR (i.status = 'IN_PROGRESS' AND ${IS_ASSIGNED}))`;

const IS_ESCALATED = `EXISTS (SELECT 1 FROM issue_flags f
                              WHERE f.issue_id = i.id AND f.cleared_at IS NULL
                                AND f.flag_type = 'ESCALATED')`;

// Unassigned issues come first, then jobs past their deadline, then by priority
// and then the oldest.
export async function findIssuesToAssign(
  offset: number,
  limit: number,
): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE ${TO_ASSIGN}
     ORDER BY CASE WHEN NOT ${IS_ASSIGNED} THEN 0
                   WHEN ${IS_ESCALATED} THEN 1 ELSE 2 END,
              CASE i.priority WHEN 'HIGH' THEN 0 WHEN 'NORMAL' THEN 1 ELSE 2 END,
              i.created_at, i.id
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { first: offset, page_size: limit },
  );
  return rows.map(toIssue);
}

export async function countIssuesToAssign(): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM issues i WHERE ${TO_ASSIGN}`,
  );
  return row.TOTAL;
}

// What an Admin can look at from the overview. TO_PRIORITISE and TO_ASSIGN hold
// only what still has to be done, unlike the pages of the Officer.
export const ISSUE_LISTS = {
  REPORTED: IN_REVIEW,
  ACKNOWLEDGED: NEEDS_PRIORITY,
  IN_PROGRESS: "i.status = 'IN_PROGRESS' AND i.closure_type IS NULL",
  RESOLVED: "i.status = 'RESOLVED' AND i.closure_type IS NULL",
  CLOSED: "i.closure_type IS NOT NULL",
  TO_PRIORITISE: `${NEEDS_PRIORITY} AND i.priority IS NULL`,
  TO_ASSIGN: `${NEEDS_PRIORITY} AND i.priority IS NOT NULL
              AND NOT ${IS_ASSIGNED}`,
};
export type IssueList = keyof typeof ISSUE_LISTS;

// Finished issues come newest first, the others with the longest wait first.
export async function findIssueList(
  list: IssueList,
  offset: number,
  limit: number,
): Promise<Issue[]> {
  const isFinished = list === "RESOLVED" || list === "CLOSED";
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE ${ISSUE_LISTS[list]}
     ORDER BY ${list === "CLOSED" ? "i.closed_at" : "status_changed_at"}
              ${isFinished ? "DESC" : ""}, i.id
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { first: offset, page_size: limit },
  );
  return rows.map(toIssue);
}

export async function countIssueList(list: IssueList): Promise<number> {
  const [row] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM issues i WHERE ${ISSUE_LISTS[list]}`,
  );
  return row.TOTAL;
}

export async function updatePriority(
  connection: Connection,
  issueId: number,
  priority: Priority,
): Promise<void> {
  await connection.execute(
    "UPDATE issues SET priority = :priority WHERE id = :id",
    { id: issueId, priority },
  );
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

const IN_BOX = `i.latitude BETWEEN :min_latitude AND :max_latitude
  AND i.longitude BETWEEN :min_longitude AND :max_longitude`;

function boxBinds(box: Box) {
  return {
    min_latitude: box.minLatitude,
    max_latitude: box.maxLatitude,
    min_longitude: box.minLongitude,
    max_longitude: box.maxLongitude,
  };
}

export async function findActiveIssuesInBox(box: Box): Promise<Issue[]> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE}
     WHERE ${IN_BOX}
       AND i.status IN ('REPORTED', 'ACKNOWLEDGED', 'IN_PROGRESS')
       AND i.closure_type IS NULL`,
    boxBinds(box),
  );
  return rows.map(toIssue);
}

export interface OpenPlace extends Location {
  id: number;
  status: IssueStatus;
  isOwn: boolean;
  createdAt: Date;
}

// What citizens see of the issues of others. A repair that is being checked
// again still counts as open.
const PUBLIC_LISTS = {
  OPEN: `i.closure_type IS NULL
    AND (i.status IN ('ACKNOWLEDGED', 'IN_PROGRESS') OR (${IS_BEING_CHECKED}))`,
  FIXED: `i.status = 'RESOLVED' AND i.closure_type IS NULL
    AND i.resolved_at > SYSTIMESTAMP - NUMTODSINTERVAL(:fixed_days, 'DAY')
    AND NOT (${IS_BEING_CHECKED})`,
};

// What a phone keeps for the time without signal: the open issues that everyone
// may see, and the citizen's own reports that nobody has reviewed yet.
export async function findOpenPlacesInBox(
  box: Box,
  citizenId: number,
): Promise<OpenPlace[]> {
  const rows = await query<
    Pick<
      IssueRow,
      "ID" | "LATITUDE" | "LONGITUDE" | "STATUS" | "CREATED_AT" | "REPORTER_ID"
    >
  >(
    `SELECT i.id, i.latitude, i.longitude, i.status, i.created_at, i.reporter_id
     FROM issues i
     WHERE ${IN_BOX} AND i.closure_type IS NULL
       AND (i.status IN ('ACKNOWLEDGED', 'IN_PROGRESS')
            OR (i.status = 'REPORTED' AND i.reporter_id = :citizen_id))`,
    { ...boxBinds(box), citizen_id: citizenId },
  );
  return rows.map((row) => ({
    id: row.ID,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    status: row.STATUS,
    isOwn: row.REPORTER_ID === citizenId,
    createdAt: row.CREATED_AT,
  }));
}

export async function findOpenPublicPlaces(): Promise<
  (Location & { id: number; createdAt: Date })[]
> {
  const rows = await query<
    Pick<IssueRow, "ID" | "LATITUDE" | "LONGITUDE" | "CREATED_AT">
  >(
    `SELECT i.id, i.latitude, i.longitude, i.created_at FROM issues i
     WHERE ${PUBLIC_LISTS.OPEN}`,
  );
  return rows.map((row) => ({
    id: row.ID,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    createdAt: row.CREATED_AT,
  }));
}

// The newest open reports, in the whole city or in one ward.
export async function findOpenPublicIssues(
  wardNumber: number | null,
  offset: number,
  limit: number,
): Promise<{ issues: Issue[]; total: number }> {
  return findPublicPage(
    `${PUBLIC_LISTS.OPEN}
     AND (:ward_number IS NULL OR i.ward_number = :ward_number)`,
    "i.created_at DESC, i.id DESC",
    { ward_number: { val: wardNumber, type: oracledb.NUMBER } },
    offset,
    limit,
  );
}

export async function findFixedIssues(
  days: number,
  offset: number,
  limit: number,
): Promise<{ issues: Issue[]; total: number }> {
  return findPublicPage(
    PUBLIC_LISTS.FIXED,
    "i.resolved_at DESC, i.id DESC",
    { fixed_days: days },
    offset,
    limit,
  );
}

async function findPublicPage(
  condition: string,
  order: string,
  binds: Record<string, BindParameter | number>,
  offset: number,
  limit: number,
): Promise<{ issues: Issue[]; total: number }> {
  const rows = await query<IssueRow>(
    `${SELECT_ISSUE} WHERE ${condition} ORDER BY ${order}
     OFFSET :first ROWS FETCH NEXT :page_size ROWS ONLY`,
    { ...binds, first: offset, page_size: limit },
  );
  const [{ TOTAL }] = await query<{ TOTAL: number }>(
    `SELECT COUNT(*) AS total FROM issues i WHERE ${condition}`,
    binds,
  );
  return { issues: rows.map(toIssue), total: TOTAL };
}

export type PinList = "active" | "fixed" | "mine";

export interface Pin extends Location {
  id: number;
  status: IssueStatus;
  isBeingChecked: boolean;
}

// "mine" has the own reports that are not closed, also before the review.
export async function findPins(
  list: PinList,
  box: Box,
  citizenId: number,
  fixedDays: number,
  limit: number,
): Promise<Pin[]> {
  const binds: Record<string, number> = { ...boxBinds(box), max_pins: limit };
  let condition = PUBLIC_LISTS.OPEN;
  if (list === "fixed") {
    condition = PUBLIC_LISTS.FIXED;
    binds.fixed_days = fixedDays;
  } else if (list === "mine") {
    condition = "i.reporter_id = :citizen_id AND i.closure_type IS NULL";
    binds.citizen_id = citizenId;
  }
  const rows = await query<
    Pick<
      IssueRow,
      "ID" | "LATITUDE" | "LONGITUDE" | "STATUS" | "IS_BEING_CHECKED"
    >
  >(
    `SELECT i.id, i.latitude, i.longitude, i.status,
            CASE WHEN ${IS_BEING_CHECKED} THEN 1 ELSE 0 END AS is_being_checked
     FROM issues i WHERE ${IN_BOX} AND ${condition}
     ORDER BY i.created_at DESC, i.id DESC
     FETCH FIRST :max_pins ROWS ONLY`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    latitude: row.LATITUDE,
    longitude: row.LONGITUDE,
    status: row.STATUS,
    isBeingChecked: row.IS_BEING_CHECKED === 1,
  }));
}

// Approved repairs that citizens cannot see yet, newest first.
export async function findRepairsToPublish(
  offset: number,
  limit: number,
): Promise<{ issues: Issue[]; total: number }> {
  return findPublicPage(
    NEEDS_AFTER_PHOTO,
    "i.resolved_at DESC, i.id DESC",
    {},
    offset,
    limit,
  );
}

// How many seconds ago each report of the last hour was sent, newest first. A
// new photo for an earlier report counts too.
export async function findReportAges(
  connection: Connection,
  reporterId: number,
): Promise<number[]> {
  const rows = await queryOn<{ AGE: number }>(
    connection,
    `SELECT (CAST(SYS_EXTRACT_UTC(SYSTIMESTAMP) AS DATE)
             - CAST(SYS_EXTRACT_UTC(p.created_at) AS DATE)) * 86400 AS age
     FROM issues i JOIN issue_photos p ON p.issue_id = i.id
     WHERE i.reporter_id = :reporter_id AND p.kind IN ('REPORT', 'REPLACED')
       AND p.created_at > SYSTIMESTAMP - INTERVAL '1' HOUR
     ORDER BY p.created_at DESC`,
    { reporter_id: reporterId },
  );
  return rows.map((row) => row.AGE);
}

export async function insertIssue(
  connection: Connection,
  issue: NewIssue,
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO issues (reporter_id, status, description, latitude, longitude,
                         ward_number, repair_round, created_at)
     VALUES (:reporter_id, :status, :description, :latitude, :longitude,
             :ward_number, 1, SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      reporter_id: issue.reporterId,
      status: issue.status,
      description: {
        val: issue.description ?? null,
        type: oracledb.STRING,
      },
      latitude: issue.latitude,
      longitude: issue.longitude,
      ward_number: { val: issue.wardNumber ?? null, type: oracledb.NUMBER },
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

export async function insertStatusChange(
  connection: Connection,
  change: {
    issueId: number;
    from?: IssueStatus;
    to: IssueStatus;
    actor: User;
    reason?: string;
  },
): Promise<void> {
  await connection.execute(
    `INSERT INTO issue_status_history (issue_id, from_status, to_status, actor_id,
                                       actor_role, reason, created_at)
     VALUES (:issue_id, :from_status, :to_status, :actor_id,
             :actor_role, :reason, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      issue_id: change.issueId,
      from_status: change.from ?? null,
      to_status: change.to,
      actor_id: change.actor.id,
      actor_role: change.actor.role,
      reason: change.reason ?? null,
    },
  );
}

// Only domain/issueStatus.ts may call updateStatus and updateClosure, because
// it checks the rules and writes the history.
export async function updateStatus(
  connection: Connection,
  issue: Issue,
  to: IssueStatus,
): Promise<void> {
  const isReopened = issue.status === "RESOLVED";
  await connection.execute(
    `UPDATE issues
     SET status = :status,
         repair_round = :repair_round,
         resolved_at = CASE WHEN :status = 'RESOLVED'
                       THEN SYSTIMESTAMP AT TIME ZONE 'UTC' END,
         feedback_until = NULL
     WHERE id = :id`,
    {
      id: issue.id,
      status: to,
      repair_round: isReopened ? issue.repairRound + 1 : issue.repairRound,
    },
  );
}

export async function setFeedbackEnd(
  connection: Connection,
  issueId: number,
  days: number,
): Promise<void> {
  await connection.execute(
    `UPDATE issues SET feedback_until = resolved_at + NUMTODSINTERVAL(:days, 'DAY')
     WHERE id = :id`,
    { id: issueId, days },
  );
}

export async function updateClosure(
  connection: Connection,
  issueId: number,
  type: Closure["type"],
  reason: string,
  closedBy: number,
): Promise<void> {
  await connection.execute(
    `UPDATE issues
     SET closure_type = :type, closure_reason = :reason, closed_by = :closed_by,
         closed_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE id = :id`,
    { id: issueId, type, reason, closed_by: closedBy },
  );
}

// The issue has the status it had before.
export async function removeClosure(
  connection: Connection,
  issueId: number,
): Promise<void> {
  await connection.execute(
    `UPDATE issues
     SET closure_type = NULL, closure_reason = NULL, closed_by = NULL,
         closed_at = NULL
     WHERE id = :id`,
    { id: issueId },
  );
}

export async function findClosedBy(
  connection: Connection,
  issueId: number,
): Promise<number | null> {
  const [row] = await queryOn<{ CLOSED_BY: number | null }>(
    connection,
    "SELECT closed_by FROM issues WHERE id = :id",
    { id: issueId },
  );
  return row.CLOSED_BY;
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
