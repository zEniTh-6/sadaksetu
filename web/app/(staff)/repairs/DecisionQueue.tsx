"use client";

import { getRepairsToDecide } from "@/lib/repairs";
import { messages } from "@/messages";
import styles from "../evidence/Evidence.module.css";
import { LateArrival } from "../LateArrival";
import { RepairQueue } from "../evidence/RepairQueue";

const { evidence, repairs } = messages;

export function DecisionQueue() {
  return (
    <RepairQueue
      load={getRepairsToDecide}
      href="/repairs"
      texts={repairs}
      lastColumn={{
        heading: evidence.columns.finding,
        cell: ({ finding, lateArrival }) => (
          <>
            <p className={styles.strong}>{evidence.findingNames[finding]}</p>
            <LateArrival times={lateArrival} />
          </>
        ),
      }}
    />
  );
}
