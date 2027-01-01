"use client";

import { getRepairsToVisit } from "@/lib/repairs";
import { messages } from "@/messages";
import styles from "./Evidence.module.css";
import { RepairQueue } from "./RepairQueue";

const { evidence } = messages;

export function EvidenceQueue() {
  return (
    <RepairQueue
      load={getRepairsToVisit}
      href="/evidence"
      texts={evidence}
      lastColumn={{
        heading: evidence.columns.visit,
        cell: ({ ownVisit, revisitReason }) => (
          <>
            <p className={styles.strong}>{evidence.visits[ownVisit]}</p>
            {revisitReason && (
              <p className={styles.short}>
                {evidence.askedAgain(revisitReason)}
              </p>
            )}
          </>
        ),
      }}
    />
  );
}
