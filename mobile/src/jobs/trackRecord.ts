import type {
  ApprovedJob,
  Cause,
  Figures,
  RepairReturn,
} from "../api/trackRecord";

const CAUSES: Record<Cause, string> = {
  POOR_REPAIR: "Poor repair",
  UTILITY_WORK: "Utility work",
  DRAINAGE: "Drainage",
  HEAVY_TRAFFIC: "Heavy traffic",
  DIFFERENT_POTHOLE: "A different pothole",
  NOT_KNOWN: "Not known",
};

export const OUTCOMES: Record<ApprovedJob["outcome"], string> = {
  HELD: "The repair held",
  POOR: "Came back because of poor repair",
  OTHER: "Came back for another cause",
  UNKNOWN: "Came back, cause not known",
  EARLY: "Too early to say if it held",
};

export function returnText({ type, cause, reason }: RepairReturn): string {
  const what =
    type === "DISPUTE" ? "SMKC reopened this repair" : "Reported again here";
  return cause
    ? `${what}. ${CAUSES[cause]}: ${reason}`
    : `${what}. Cause not recorded`;
}

export interface RecordLine {
  label: string;
  value: string;
  notes: string[];
}

export function recordLines(figures: Figures): RecordLine[] {
  const { onTime, sentBack, held, disputes, openJobs, takenAwayLate } = figures;
  const shown = (
    { isEnough, total }: { isEnough: boolean; total: number },
    value: number,
  ) =>
    isEnough
      ? `${value} of ${total}`
      : `Not enough data (${total} ${total === 1 ? "case" : "cases"})`;
  const notes = (...entries: [number, string][]) =>
    entries.filter(([value]) => value > 0).map(([, text]) => text);
  return [
    {
      label: "On time",
      value: shown(onTime, onTime.onTime),
      notes: onTime.isEnough
        ? notes([
            onTime.afterExtension,
            `${onTime.afterExtension} of them after an extension`,
          ])
        : [],
    },
    {
      label: "Jobs sent back",
      value: shown(sentBack, sentBack.jobs),
      notes: sentBack.isEnough
        ? notes(
            [sentBack.notRepaired, `Not repaired: ${sentBack.notRepaired}`],
            [
              sentBack.partlyRepaired,
              `Partly repaired: ${sentBack.partlyRepaired}`,
            ],
          )
        : [],
    },
    {
      label: "Repairs that held",
      value: shown(held, held.held),
      notes: notes(
        [held.unknownCause, `Came back, cause not known: ${held.unknownCause}`],
        [held.otherCause, `Came back for another cause: ${held.otherCause}`],
        [held.tooEarly, `Too early to say: ${held.tooEarly}`],
      ),
    },
    {
      label: "Disputes upheld",
      value: shown(disputes, disputes.poorRepair),
      notes: notes(
        [disputes.unknownCause, `Cause not recorded: ${disputes.unknownCause}`],
        [disputes.otherCause, `Another cause: ${disputes.otherCause}`],
      ),
    },
    {
      label: "Open jobs",
      value: String(openJobs.total),
      notes: notes([openJobs.overdue, `${openJobs.overdue} overdue`]),
    },
    { label: "Taken away late", value: String(takenAwayLate), notes: [] },
  ];
}
