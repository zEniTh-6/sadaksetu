import { findEndedFeedback, insertNoResponses } from "../db/feedback";
import { lockIssue } from "../db/issues";
import type { JobHandlers } from "./runJobs";

// An open dispute stays open, because only an Admin decides about it.
export function closeFeedback(getTime = () => new Date()): JobHandlers {
  return {
    CLOSE_FEEDBACK: async (connection) => {
      const now = getTime();
      let silent = 0;
      for (const issueId of await findEndedFeedback(connection, now)) {
        const issue = await lockIssue(connection, issueId);
        if (issue?.feedbackUntil && issue.feedbackUntil <= now) {
          silent += await insertNoResponses(
            connection,
            issueId,
            issue.repairRound,
          );
        }
      }
      return `${silent} people gave no answer`;
    },
  };
}
