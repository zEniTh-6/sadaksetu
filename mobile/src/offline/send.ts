import { sendReport, supportIssue } from "../api/issues";
import { sendProgress, sendRepair, startWork } from "../api/jobs";
import { saveRecheck, sendRecheckPhoto } from "../api/rechecks";
import { saveCheck, sendCheckPhoto } from "../api/siteChecks";
import { saveFinding, sendSitePhoto } from "../api/visits";
import type { ReportPhoto, VoiceRecording } from "../report/draft";
import type { Action } from "./actions";

// What the server answers, if a screen needs it.
export interface Answer {
  id?: number;
  reference?: string;
}

export async function sendAction(
  clientRequestId: string,
  action: Action,
  photos: ReportPhoto[],
  recording?: VoiceRecording,
): Promise<Answer> {
  switch (action.type) {
    case "REPORT":
      return sendReport({
        ...action.report,
        clientRequestId,
        photo: photos[0],
        recording,
      });
    case "SUPPORT":
      await supportIssue(action.issueId);
      return {};
    case "START":
      await startWork(action);
      return {};
    case "PROGRESS":
      await sendProgress(action, {
        ...action.evidence,
        clientRequestId,
        photos,
      });
      return {};
    case "REPAIR":
      await sendRepair(action, { ...action.evidence, clientRequestId, photos });
      return {};
    case "SITE_PHOTO":
      await sendSitePhoto(action, {
        ...action.evidence,
        clientRequestId,
        photos,
      });
      return {};
    case "FINDING":
      await saveFinding(action, clientRequestId);
      return {};
    case "RECHECK_PHOTO":
      await sendRecheckPhoto(action.reinspectionId, {
        ...action.evidence,
        clientRequestId,
        photos,
      });
      return {};
    case "RECHECK_FINDING":
      await saveRecheck(action.reinspectionId, action.finding, clientRequestId);
      return {};
    case "CHECK_PHOTO":
      await sendCheckPhoto(action.siteCheckId, {
        ...action.evidence,
        clientRequestId,
        photos,
      });
      return {};
    case "CHECK_FINDING":
      await saveCheck(action.siteCheckId, action.finding, clientRequestId);
      return {};
  }
}
