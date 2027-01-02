import type { Figures } from "@/lib/trackRecord";
import { messages } from "@/messages";
import styles from "./RecordFigures.module.css";

const { trackRecord } = messages;
const { figures: texts } = trackRecord;

interface Line {
  label: string;
  value: string;
  notes: (string | false)[];
}

export function recordLines(figures: Figures): Line[] {
  const { onTime, sentBack, held, disputes, openJobs, takenAwayLate } = figures;
  const orTooFew = (
    { isEnough, total }: { isEnough: boolean; total: number },
    value: string,
  ) => (isEnough ? value : texts.notEnough(total));
  return [
    {
      label: texts.onTime,
      value: orTooFew(onTime, texts.of(onTime.onTime, onTime.total)),
      notes: [
        onTime.isEnough &&
          onTime.afterExtension > 0 &&
          texts.afterExtension(onTime.afterExtension),
      ],
    },
    {
      label: texts.sentBack,
      value: orTooFew(sentBack, texts.of(sentBack.jobs, sentBack.total)),
      notes: [
        sentBack.isEnough &&
          sentBack.notRepaired > 0 &&
          texts.notRepaired(sentBack.notRepaired),
        sentBack.isEnough &&
          sentBack.partlyRepaired > 0 &&
          texts.partlyRepaired(sentBack.partlyRepaired),
      ],
    },
    {
      label: texts.held,
      value: orTooFew(held, texts.of(held.held, held.total)),
      notes: [
        held.unknownCause > 0 && texts.cameBackUnknown(held.unknownCause),
        held.otherCause > 0 && texts.cameBackOther(held.otherCause),
        held.tooEarly > 0 && texts.tooEarly(held.tooEarly),
      ],
    },
    {
      label: texts.disputes,
      value: orTooFew(disputes, texts.of(disputes.poorRepair, disputes.total)),
      notes: [
        disputes.unknownCause > 0 &&
          texts.disputeUnknown(disputes.unknownCause),
        disputes.otherCause > 0 && texts.disputeOther(disputes.otherCause),
      ],
    },
    {
      label: texts.openJobs,
      value: String(openJobs.total),
      notes: [openJobs.overdue > 0 && texts.overdue(openJobs.overdue)],
    },
    {
      label: texts.takenAwayLate,
      value: String(takenAwayLate),
      notes: [],
    },
  ];
}

export function RecordFigures({ figures }: { figures: Figures }) {
  return (
    <dl className={styles.list}>
      {recordLines(figures).map(({ label, value, notes }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{[value, ...notes.filter(Boolean)].join(", ")}</dd>
        </div>
      ))}
    </dl>
  );
}
