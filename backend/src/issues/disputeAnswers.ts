import type { Connection } from "oracledb";
import type { Dispute } from "../db/disputes";
import { findFeedbackAnswers } from "../db/feedback";
import { photoUrls } from "../officer/hiddenRepairs";

// What citizens say, for people who must not see who said it: the reason and the
// photos of everyone who still says "not fixed" in this dispute.
export async function anonymousAnswers(
  connection: Connection,
  dispute: Dispute,
  photoBase?: string,
) {
  const answers = await findFeedbackAnswers(
    connection,
    dispute.issueId,
    dispute.repairRound,
  );
  const people = [...new Set(answers.map(({ feedbackId }) => feedbackId))];
  return people.flatMap((id) => {
    const own = answers.filter(
      ({ feedbackId, disputeId }) =>
        feedbackId === id && disputeId === dispute.id,
    );
    const last = own.at(-1);
    if (last?.answer !== "NOT_FIXED") {
      return [];
    }
    return [
      {
        reason: last.reason!,
        sentAt: last.sentAt,
        photos: own.flatMap(({ photo }) =>
          photo
            ? [
                {
                  id: photo.id,
                  capturedAt: photo.capturedAt,
                  ...photoUrls(dispute.issueId, photo.id, photoBase),
                },
              ]
            : [],
        ),
      },
    ];
  });
}
