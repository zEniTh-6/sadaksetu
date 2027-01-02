import oracledb, { type Connection } from "oracledb";
import type { AiModel } from "../ai/AiClient";
import type { TextState, VoiceLanguage } from "../domain/recordings";
import { query, queryOn, readBlob } from "./pool";

export interface NewRecording {
  issueId: number;
  language: VoiceLanguage;
  content: Buffer;
  durationMs: number;
  textState: TextState;
}

export async function insertRecording(
  connection: Connection,
  { issueId, language, content, durationMs, textState }: NewRecording,
): Promise<void> {
  await connection.execute(
    `INSERT INTO issue_recordings (issue_id, language, content, size_bytes,
                                   duration_ms, text_state, created_at)
     VALUES (:issue_id, :language, :content, :size_bytes, :duration_ms,
             :text_state, SYSTIMESTAMP AT TIME ZONE 'UTC')`,
    {
      issue_id: issueId,
      language,
      content: { val: content, type: oracledb.DB_TYPE_BLOB },
      size_bytes: content.length,
      duration_ms: durationMs,
      text_state: textState,
    },
  );
}

export async function readRecording(
  issueId: number,
): Promise<{ language: VoiceLanguage; content: Buffer } | undefined> {
  const row = await readBlob<[VoiceLanguage, Buffer]>(
    `SELECT language, content FROM issue_recordings
     WHERE issue_id = :issue_id AND content IS NOT NULL`,
    { issue_id: issueId },
  );
  return row && { language: row[0], content: row[1] };
}

export interface RecordingDetails {
  // What the service wrote, before an Officer corrected it.
  originalText: string | null;
  checkedBy: string | null;
  checkedAt: Date | null;
  deletedAt: Date | null;
}

export async function findRecordingDetails(
  issueId: number,
): Promise<RecordingDetails | undefined> {
  const [row] = await query<{
    ORIGINAL_TEXT: string | null;
    FULL_NAME: string | null;
    CHECKED_AT: Date | null;
    DELETED_AT: Date | null;
  }>(
    `SELECT r.original_text, u.full_name, r.checked_at, r.deleted_at
     FROM issue_recordings r LEFT JOIN users u ON u.id = r.checked_by
     WHERE r.issue_id = :issue_id`,
    { issue_id: issueId },
  );
  return (
    row && {
      originalText: row.ORIGINAL_TEXT,
      checkedBy: row.FULL_NAME,
      checkedAt: row.CHECKED_AT,
      deletedAt: row.DELETED_AT,
    }
  );
}

// The issue has to be locked, and the text must still be waited for. Without a
// text the recording was not understood.
export async function saveWrittenText(
  connection: Connection,
  issueId: number,
  text: string | null,
  model?: AiModel,
): Promise<void> {
  if (text) {
    await saveDescription(connection, issueId, text);
  }
  await connection.execute(
    `UPDATE issue_recordings
     SET text_state = :state, original_text = :text, model_name = :model_name,
         model_version = :model_version
     WHERE issue_id = :issue_id`,
    {
      issue_id: issueId,
      state: text ? "UNCHECKED" : "NOT_TRANSCRIBED",
      text,
      model_name: model?.name ?? null,
      model_version: model?.version ?? null,
    },
  );
}

export async function saveCheckedText(
  connection: Connection,
  issueId: number,
  text: string,
  officerId: number,
): Promise<void> {
  await saveDescription(connection, issueId, text);
  await connection.execute(
    `UPDATE issue_recordings
     SET text_state = 'OFFICER', checked_by = :officer_id,
         checked_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
     WHERE issue_id = :issue_id`,
    { issue_id: issueId, officer_id: officerId },
  );
}

async function saveDescription(
  connection: Connection,
  issueId: number,
  text: string,
): Promise<void> {
  await connection.execute(
    "UPDATE issues SET description = :text WHERE id = :issue_id",
    { issue_id: issueId, text },
  );
}

// A text that was not written out by now never will be. Returns false if there
// was nothing to delete.
export async function deleteRecording(
  connection: Connection,
  issueId: number,
): Promise<boolean> {
  const result = await connection.execute(
    `UPDATE issue_recordings
     SET content = NULL, deleted_at = SYSTIMESTAMP AT TIME ZONE 'UTC',
         text_state = CASE text_state WHEN 'WAITING' THEN 'NOT_TRANSCRIBED'
                      ELSE text_state END
     WHERE issue_id = :issue_id AND content IS NOT NULL`,
    { issue_id: issueId },
  );
  return result.rowsAffected === 1;
}

// The recordings of reports that are finished, with the issue that decides.
export async function findFinishedRecordings(
  connection: Connection,
): Promise<{ issueId: number; decidedBy: number }[]> {
  const rows = await queryOn<{ ISSUE_ID: number; DECIDED_BY: number }>(
    connection,
    `SELECT r.issue_id, NVL(l.main_issue_id, r.issue_id) AS decided_by
     FROM issue_recordings r
     JOIN issues i ON i.id = r.issue_id
     LEFT JOIN issue_links l ON l.issue_id = i.id AND l.link_type = 'DUPLICATE'
       AND l.state = 'CONFIRMED' AND i.closure_type = 'DUPLICATE'
     JOIN issues d ON d.id = NVL(l.main_issue_id, r.issue_id)
     WHERE r.content IS NOT NULL
       AND (d.closure_type IS NOT NULL OR d.status = 'RESOLVED')
     ORDER BY decided_by, r.issue_id`,
    {},
  );
  return rows.map((row) => ({
    issueId: row.ISSUE_ID,
    decidedBy: row.DECIDED_BY,
  }));
}
