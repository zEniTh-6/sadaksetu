"use client";

import { getRepairsToDecide } from "@/lib/repairs";
import { messages } from "@/messages";
import styles from "../evidence/Evidence.module.css";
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
        cell: ({ finding }) => (
          <span className={styles.strong}>
            {evidence.findingNames[finding]}
          </span>
        ),
      }}
    />
  );
}
