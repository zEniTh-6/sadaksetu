import oracledb, { type Connection } from "oracledb";
import type {
  AiModel,
  Fingerprint,
  PhotoRisk,
  PhotoVerdict,
  TextSimilarity,
} from "../ai/AiClient";
import type { Issue } from "./issues";
import { AI_JOBS, type JobState } from "./jobs";
import { idList, query, queryOn } from "./pool";

export type RiskResult = NonNullable<PhotoRisk["result"]>;

interface NewResult {
  photoId: number;
  type: "PHOTO" | "RISK" | "FINGERPRINT";
  model: AiModel;
  confidence?: number;
  verdict?: PhotoVerdict["verdict"];
  reason?: PhotoVerdict["reason"];
  risk?: RiskResult;
}

async function insertResult(
  connection: Connection,
  { photoId, type, model, confidence, verdict, reason, risk }: NewResult,
): Promise<void> {
  const number = (value: number | undefined) => ({
    val: value ?? null,
    type: oracledb.NUMBER,
  });
  await connection.execute(
    `INSERT INTO ai_results (photo_id, check_type, verdict, reason_code,
                             confidence, risk, risk_level, pothole_count,
                             pothole_size, model_name, model_version, created_at)
     VALUES (:photo_id, :check_type, :verdict, :reason_code,
             :confidence, :risk, :risk_level, :pothole_count,
             :pothole_size, :model_name, :model_version,
             SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      photo_id: photoId,
      check_type: type,
      verdict: verdict ?? null,
      reason_code: reason ?? null,
      confidence: number(confidence),
      risk: number(risk?.risk),
      risk_level: risk?.level ?? null,
      pothole_count: number(risk?.count),
      pothole_size: number(risk?.size),
      model_name: model.name,
      model_version: model.version,
    },
  );
}

export function insertVerdict(
  connection: Connection,
  photoId: number,
  { verdict, reason, confidence, model }: PhotoVerdict,
): Promise<void> {
  return insertResult(connection, {
    photoId,
    type: "PHOTO",
    model,
    confidence,
    verdict,
    reason,
  });
}

export async function insertRisk(
  connection: Connection,
  photoId: number,
  { result, model }: PhotoRisk,
): Promise<void> {
  if (result) {
    await insertResult(connection, {
      photoId,
      type: "RISK",
      model,
      confidence: result.confidence,
      risk: result,
    });
  }
}

export async function insertFingerprint(
  connection: Connection,
  photoId: number,
  { fingerprint, model }: Fingerprint,
): Promise<void> {
  await insertResult(connection, { photoId, type: "FINGERPRINT", model });
  await connection.execute(
    "UPDATE issue_photos SET perceptual_hash = :hash WHERE id = :id",
    { hash: fingerprint, id: photoId },
  );
}

export async function hasVerdict(
  connection: Connection,
  photoId: number,
): Promise<boolean> {
  const rows = await queryOn(
    connection,
    `SELECT id FROM ai_results
     WHERE photo_id = :photo_id AND check_type = 'PHOTO'`,
    { photo_id: photoId },
  );
  return rows.length > 0;
}

export type AiCheck =
  | { state: "PENDING" | "FAILED" }
  | {
      state: "DONE";
      verdict: PhotoVerdict["verdict"];
      reason: PhotoVerdict["reason"];
      confidence: number;
      model: AiModel;
      checkedAt: Date;
      // When the citizen chose "Submit anyway".
      confirmedAt: Date | null;
      risk: RiskResult | null;
    };

// What the service said about the photo of a report. FAILED is after the last
// try, until somebody starts the check again.
export async function findAiCheck(issueId: number): Promise<AiCheck> {
  const [row] = await query<{
    VERDICT: PhotoVerdict["verdict"] | null;
    REASON_CODE: PhotoVerdict["reason"];
    CONFIDENCE: number;
    MODEL_NAME: string;
    MODEL_VERSION: string;
    CREATED_AT: Date;
    CONFIRMED_AT: Date | null;
    RISK: number | null;
    RISK_LEVEL: RiskResult["level"];
    POTHOLE_COUNT: number;
    POTHOLE_SIZE: number;
    RISK_CONFIDENCE: number;
    JOB_STATE: JobState | null;
  }>(
    `SELECT r.verdict, r.reason_code, r.confidence, r.model_name,
            r.model_version, r.created_at, r.confirmed_at,
            k.risk, k.risk_level, k.pothole_count, k.pothole_size,
            k.confidence AS risk_confidence,
            (SELECT MAX(j.state) KEEP (DENSE_RANK LAST ORDER BY j.id)
             FROM jobs j
             WHERE j.entity_id = p.id AND j.job_type = 'AI_CHECK') AS job_state
     FROM issue_photos p
     LEFT JOIN ai_results r ON r.photo_id = p.id AND r.check_type = 'PHOTO'
     LEFT JOIN ai_results k ON k.photo_id = p.id AND k.check_type = 'RISK'
     WHERE p.issue_id = :issue_id AND p.kind = 'REPORT'`,
    { issue_id: issueId },
  );
  if (!row?.VERDICT) {
    return { state: row?.JOB_STATE === "FAILED" ? "FAILED" : "PENDING" };
  }
  return {
    state: "DONE",
    verdict: row.VERDICT,
    reason: row.REASON_CODE,
    confidence: row.CONFIDENCE,
    model: { name: row.MODEL_NAME, version: row.MODEL_VERSION },
    checkedAt: row.CREATED_AT,
    confirmedAt: row.CONFIRMED_AT,
    risk:
      row.RISK === null
        ? null
        : {
            risk: row.RISK,
            level: row.RISK_LEVEL,
            count: row.POTHOLE_COUNT,
            size: row.POTHOLE_SIZE,
            confidence: row.RISK_CONFIDENCE,
          },
  };
}

// Returns false if the citizen had already confirmed the photo.
export async function confirmPhoto(
  connection: Connection,
  photoId: number,
): Promise<boolean> {
  const result = await connection.execute(
    `UPDATE ai_results SET confirmed_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE photo_id = :photo_id AND check_type = 'PHOTO'
       AND confirmed_at IS NULL`,
    { photo_id: photoId },
  );
  return result.rowsAffected === 1;
}

// The risk from 0 to 1 of each issue that has one.
export async function findRisks(
  connection: Connection,
  issueIds: number[],
): Promise<Map<number, number>> {
  if (issueIds.length === 0) {
    return new Map();
  }
  const ids = idList(issueIds);
  const rows = await queryOn<{ ISSUE_ID: number; RISK: number }>(
    connection,
    `SELECT p.issue_id, r.risk
     FROM ai_results r JOIN issue_photos p ON p.id = r.photo_id
     WHERE p.issue_id IN (${ids.sql}) AND p.kind = 'REPORT'
       AND r.check_type = 'RISK'`,
    ids.binds,
  );
  return new Map(rows.map((row) => [row.ISSUE_ID, row.RISK]));
}

export async function findFingerprints(
  issueIds: number[],
): Promise<Map<number, string | null>> {
  const ids = idList(issueIds);
  const rows = await query<{
    ISSUE_ID: number;
    PERCEPTUAL_HASH: string | null;
  }>(
    `SELECT issue_id, perceptual_hash FROM issue_photos
     WHERE issue_id IN (${ids.sql}) AND kind = 'REPORT'`,
    ids.binds,
  );
  return new Map(rows.map((row) => [row.ISSUE_ID, row.PERCEPTUAL_HASH]));
}

export async function insertTextScores(
  connection: Connection,
  issue: Pick<Issue, "id">,
  others: Pick<Issue, "id">[],
  { similarities, model }: TextSimilarity,
): Promise<void> {
  for (const [index, other] of others.entries()) {
    await connection.execute(
      `INSERT INTO text_scores (issue_id, other_issue_id, similarity,
                                model_name, model_version, created_at)
       SELECT :issue_id, :other_id, :similarity, :model_name, :model_version,
              SYSTIMESTAMP AT TIME ZONE 'UTC'
       FROM dual
       WHERE NOT EXISTS (SELECT 1 FROM text_scores
                         WHERE issue_id = :issue_id
                           AND other_issue_id = :other_id)`,
      {
        issue_id: issue.id,
        other_id: other.id,
        similarity: similarities[index],
        model_name: model.name,
        model_version: model.version,
      },
    );
  }
}

// After a description has changed.
export async function deleteTextScores(
  connection: Connection,
  issueId: number,
): Promise<void> {
  await connection.execute(
    "DELETE FROM text_scores WHERE issue_id = :id OR other_issue_id = :id",
    { id: issueId },
  );
}

// The later report is compared with the earlier ones, so a score can be stored
// with either of the two.
export async function findTextScores(
  issueId: number,
): Promise<Map<number, number>> {
  const rows = await query<{ OTHER_ID: number; SIMILARITY: number }>(
    `SELECT CASE WHEN issue_id = :id THEN other_issue_id ELSE issue_id END
              AS other_id,
            similarity
     FROM text_scores WHERE issue_id = :id OR other_issue_id = :id`,
    { id: issueId },
  );
  return new Map(rows.map((row) => [row.OTHER_ID, row.SIMILARITY]));
}

export async function findLastAiAnswer(
  connection: Connection,
): Promise<Date | null> {
  const [row] = await queryOn<{ LAST_AT: Date | null }>(
    connection,
    `SELECT MAX(last_at) AS last_at FROM (
       SELECT MAX(created_at) AS last_at FROM ai_results
       UNION ALL
       SELECT MAX(created_at) FROM text_scores)`,
    {},
  );
  return row.LAST_AT;
}

// Starts the failed checks again and returns how many there were.
export async function requeueFailedChecks(
  connection: Connection,
): Promise<number> {
  const types = AI_JOBS.map((type) => `'${type}'`).join(", ");
  const result = await connection.execute(
    `UPDATE jobs SET state = 'QUEUED', attempts = 0, finished_at = NULL,
                     run_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE state = 'FAILED' AND job_type IN (${types})`,
  );
  return result.rowsAffected ?? 0;
}
