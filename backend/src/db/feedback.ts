import oracledb, { type Connection } from "oracledb";
import type { Answer, AnswerFacts, NotFixedReason } from "../domain/disputes";
import type { PhotoDetails } from "./issuePhotos";
import { queryOn, timeBind } from "./pool";

// A person who was asked about a repair.
export interface FeedbackPerson {
  id: number;
  issueId: number;
  userId: number;
  fullName: string;
  repairRound: number;
}

export interface FeedbackAnswer extends AnswerFacts {
  id: number;
  feedbackId: number;
  sentAt: Date;
  photo: (PhotoDetails & { id: number }) | null;
}

export async function insertFeedbackList(
  connection: Connection,
  issueId: number,
  repairRound: number,
  userIds: Iterable<number>,
): Promise<void> {
  for (const userId of userIds) {
    await connection.execute(
      `INSERT INTO feedback (issue_id, user_id, repair_round, created_at)
       VALUES (:issue_id, :user_id, :repair_round,
               SYSTIMESTAMP AT TIME ZONE 'UTC')`,
      { issue_id: issueId, user_id: userId, repair_round: repairRound },
    );
  }
}

async function findPeople(
  connection: Connection,
  condition: string,
  binds: Record<string, number>,
): Promise<FeedbackPerson[]> {
  const rows = await queryOn<{
    ID: number;
    ISSUE_ID: number;
    USER_ID: number;
    FULL_NAME: string;
    REPAIR_ROUND: number;
  }>(
    connection,
    `SELECT f.id, f.issue_id, f.user_id, u.full_name, f.repair_round
     FROM feedback f JOIN users u ON u.id = f.user_id
     WHERE ${condition} ORDER BY f.repair_round, f.id`,
    binds,
  );
  return rows.map((row) => ({
    id: row.ID,
    issueId: row.ISSUE_ID,
    userId: row.USER_ID,
    fullName: row.FULL_NAME,
    repairRound: row.REPAIR_ROUND,
  }));
}

export function findFeedbackPeople(
  connection: Connection,
  issueId: number,
  repairRound: number,
): Promise<FeedbackPerson[]> {
  return findPeople(
    connection,
    "f.issue_id = :issue_id AND f.repair_round = :repair_round",
    { issue_id: issueId, repair_round: repairRound },
  );
}

// The latest time this person was asked about the issue.
export async function findFeedbackPerson(
  connection: Connection,
  issueId: number,
  userId: number,
): Promise<FeedbackPerson | undefined> {
  const people = await findPeople(
    connection,
    "f.issue_id = :issue_id AND f.user_id = :user_id",
    { issue_id: issueId, user_id: userId },
  );
  return people.at(-1);
}

// All answers of a round, oldest first.
export async function findFeedbackAnswers(
  connection: Connection,
  issueId: number,
  repairRound: number,
): Promise<FeedbackAnswer[]> {
  const rows = await queryOn<{
    ID: number;
    FEEDBACK_ID: number;
    ANSWER: AnswerFacts["answer"];
    REASON: NotFixedReason | null;
    DISPUTE_ID: number | null;
    CREATED_AT: Date;
    PHOTO_ID: number | null;
    CAPTURED_AT: Date | null;
    DEVICE_TIME: Date | null;
    RECEIVED_AT: Date;
    LATITUDE: number | null;
    LONGITUDE: number | null;
    ACCURACY_M: number | null;
  }>(
    connection,
    `SELECT a.id, a.feedback_id, a.answer, a.reason, a.dispute_id, a.created_at,
            p.id AS photo_id, p.captured_at, p.device_time, p.received_at,
            p.latitude, p.longitude, p.accuracy_m
     FROM feedback_answers a
     JOIN feedback f ON f.id = a.feedback_id
     LEFT JOIN issue_photos p ON p.feedback_answer_id = a.id
     WHERE f.issue_id = :issue_id AND f.repair_round = :repair_round
     ORDER BY a.id`,
    { issue_id: issueId, repair_round: repairRound },
  );
  return rows.map((row) => ({
    id: row.ID,
    feedbackId: row.FEEDBACK_ID,
    answer: row.ANSWER,
    reason: row.REASON,
    disputeId: row.DISPUTE_ID,
    sentAt: row.CREATED_AT,
    photo:
      row.PHOTO_ID === null
        ? null
        : {
            id: row.PHOTO_ID,
            capturedAt: row.CAPTURED_AT,
            deviceTime: row.DEVICE_TIME,
            receivedAt: row.RECEIVED_AT,
            latitude: row.LATITUDE,
            longitude: row.LONGITUDE,
            accuracyM: row.ACCURACY_M,
          },
  }));
}

export async function insertFeedbackAnswer(
  connection: Connection,
  answer: {
    feedbackId: number;
    answer: Answer;
    reason?: NotFixedReason;
    disputeId?: number;
  },
): Promise<number> {
  const result = await connection.execute<{ id: number[] }>(
    `INSERT INTO feedback_answers (feedback_id, answer, reason, dispute_id,
                                   created_at)
     VALUES (:feedback_id, :answer, :reason, :dispute_id,
             SYSTIMESTAMP AT TIME ZONE 'UTC')
     RETURNING id INTO :id`,
    {
      feedback_id: answer.feedbackId,
      answer: answer.answer,
      reason: { val: answer.reason ?? null, type: oracledb.STRING },
      dispute_id: { val: answer.disputeId ?? null, type: oracledb.NUMBER },
      id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
    },
  );
  return result.outBinds!.id[0];
}

// Silence is stored as such, so that it cannot be taken for "fixed".
export async function insertNoResponses(
  connection: Connection,
  issueId: number,
  repairRound: number,
): Promise<number> {
  const result = await connection.execute(
    `INSERT INTO feedback_answers (feedback_id, answer, created_at)
     SELECT f.id, 'NO_RESPONSE', SYSTIMESTAMP AT TIME ZONE 'UTC'
     FROM feedback f
     WHERE f.issue_id = :issue_id AND f.repair_round = :repair_round
       AND NOT EXISTS (SELECT 1 FROM feedback_answers a
                       WHERE a.feedback_id = f.id)`,
    { issue_id: issueId, repair_round: repairRound },
  );
  return result.rowsAffected ?? 0;
}

// Resolved issues whose time to answer is over and where somebody was silent.
export async function findEndedFeedback(
  connection: Connection,
  now: Date,
): Promise<number[]> {
  const rows = await queryOn<{ ID: number }>(
    connection,
    `SELECT i.id FROM issues i
     WHERE i.status = 'RESOLVED' AND i.feedback_until <= :now
       AND EXISTS (SELECT 1 FROM feedback f
                   WHERE f.issue_id = i.id AND f.repair_round = i.repair_round
                     AND NOT EXISTS (SELECT 1 FROM feedback_answers a
                                     WHERE a.feedback_id = f.id))
     ORDER BY i.id`,
    { now: timeBind(now) },
  );
  return rows.map((row) => row.ID);
}
