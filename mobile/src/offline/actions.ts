import type { NewCheckFinding } from "../api/siteChecks";
import type { NewFinding, NewRecheckFinding } from "../api/visits";
import type {
  Coordinates,
  PhoneLocation,
  VoiceRecording,
} from "../report/draft";

interface ReportDetails {
  description: string;
  pin: Coordinates;
  phoneLocation: PhoneLocation;
}

interface EvidenceDetails {
  note: string;
  phoneLocation: PhoneLocation;
}

// Everything that can wait on the phone. The photos are kept next to it.
export type Action =
  | { type: "REPORT"; report: ReportDetails }
  // With the report that the person was about to send, in case the other one is
  // closed by then.
  | { type: "SUPPORT"; issueId: number; report: ReportDetails }
  | { type: "START"; issueId: number; jobId: number; startedAt: string }
  | {
      type: "PROGRESS" | "REPAIR";
      issueId: number;
      jobId: number;
      evidence: EvidenceDetails;
    }
  | {
      type: "SITE_PHOTO";
      issueId: number;
      submissionId: number;
      revisitId: number | null;
      evidence: EvidenceDetails;
    }
  | {
      type: "FINDING";
      issueId: number;
      submissionId: number;
      revisitId: number | null;
      finding: NewFinding;
    }
  | {
      type: "RECHECK_PHOTO";
      reinspectionId: number;
      evidence: EvidenceDetails;
    }
  | {
      type: "RECHECK_FINDING";
      reinspectionId: number;
      finding: NewRecheckFinding;
    }
  | { type: "CHECK_PHOTO"; siteCheckId: number; evidence: EvidenceDetails }
  | { type: "CHECK_FINDING"; siteCheckId: number; finding: NewCheckFinding };

export interface QueuedPhoto {
  // In the folder of the item.
  name: string;
  capturedAt: string;
}

export interface QueuedRecording {
  name: string;
  language: VoiceRecording["language"];
}

export interface QueuedItem {
  // Also the client_request_id, so that sending it again never saves it twice.
  id: string;
  userId: number;
  // The last digits, to ask the right person to sign in again.
  phoneEnd: string;
  // What it is about, such as SMKC-000012.
  about: string;
  savedAt: string;
  action: Action;
  photos: QueuedPhoto[];
  // The voice message of a report.
  recording?: QueuedRecording;
  // Why the server does not take it. It then stays until the person decides.
  refusal?: { message: string; code?: string };
}

const TITLES: Record<Action["type"], string> = {
  REPORT: "New report",
  SUPPORT: "I face this too",
  START: "Start of work",
  PROGRESS: "Progress photo",
  REPAIR: "Repair photos",
  SITE_PHOTO: "Site photo",
  FINDING: "What you found",
  RECHECK_PHOTO: "Site photo of a disputed repair",
  RECHECK_FINDING: "What you found at a disputed repair",
  CHECK_PHOTO: "Site photo of a report",
  CHECK_FINDING: "What you found for a report",
};

export const titleOf = ({ action }: QueuedItem) => TITLES[action.type];

// Items of one chain are sent in the order they were made.
function chainOf({ id, action }: QueuedItem): string {
  switch (action.type) {
    case "START":
    case "PROGRESS":
    case "REPAIR":
      return `job ${action.jobId}`;
    case "SITE_PHOTO":
    case "FINDING":
      return `visit ${action.submissionId} ${action.revisitId}`;
    case "RECHECK_PHOTO":
    case "RECHECK_FINDING":
      return `recheck ${action.reinspectionId}`;
    case "CHECK_PHOTO":
    case "CHECK_FINDING":
      return `check ${action.siteCheckId}`;
    default:
      return id;
  }
}

export const isWaiting = (item: QueuedItem) => !item.refusal;

// The next item to send, oldest first. An item that has to wait longer holds up
// only its own chain.
export function nextItem(
  items: QueuedItem[],
  mayTry: (item: QueuedItem) => boolean,
): QueuedItem | undefined {
  const blocked = new Set<string>();
  for (const item of items.filter(isWaiting)) {
    const chain = chainOf(item);
    if (!blocked.has(chain) && mayTry(item)) {
      return item;
    }
    blocked.add(chain);
  }
  return undefined;
}

// Photos mean nothing without the start of the work, so they share its fate.
export function refusedWith(
  refused: QueuedItem,
  items: QueuedItem[],
): QueuedItem[] {
  return refused.action.type === "START"
    ? items.filter(
        (item) =>
          item.id !== refused.id &&
          isWaiting(item) &&
          chainOf(item) === chainOf(refused),
      )
    : [];
}
