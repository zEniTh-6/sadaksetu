import { findAddedDetails } from "../db/addedDetails";
import { insertAuditEntry } from "../db/auditLog";
import { findIssueDisputes } from "../db/disputes";
import { lockIssue } from "../db/issues";
import { deleteRecording, findFinishedRecordings } from "../db/recordings";
import { isRecordingDone } from "../domain/recordings";
import type { JobHandlers } from "./runJobs";

export function deleteRecordings(
  detailWindowDays: number,
  getTime = () => new Date(),
): JobHandlers {
  return {
    DELETE_RECORDINGS: async (connection) => {
      let count = 0;
      for (const { issueId, decidedBy } of await findFinishedRecordings(
        connection,
      )) {
        const issue = (await lockIssue(connection, decidedBy))!;
        const facts = {
          ...issue,
          hasOpenDispute: (await findIssueDisputes(connection, decidedBy)).some(
            ({ decision }) => decision === null,
          ),
          hasOpenDetails: (await findAddedDetails(connection, decidedBy)).some(
            ({ infoRequestId, decision }) =>
              infoRequestId === null && decision === null,
          ),
        };
        if (
          isRecordingDone(facts, detailWindowDays, getTime()) &&
          (await deleteRecording(connection, issueId))
        ) {
          count++;
          await insertAuditEntry(connection, {
            action: "RECORDING_DELETED",
            entityType: "ISSUE",
            entityId: issueId,
            issueId,
            evidenceRefs:
              decidedBy === issueId ? undefined : `issue:${decidedBy}`,
          });
        }
      }
      return `${count} recordings deleted`;
    },
  };
}
