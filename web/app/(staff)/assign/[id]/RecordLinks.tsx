import Link from "next/link";
import type { Contractor } from "@/lib/assignments";
import { messages } from "@/messages";
import styles from "../Assign.module.css";

const { trackRecord } = messages;

interface Props {
  contractors: Pick<Contractor, "id" | "companyName">[];
}

// Outside the list of choices, so that opening a record does not choose it.
// A new tab keeps what was filled in.
export function RecordLinks({ contractors }: Props) {
  return (
    <div>
      <p>{trackRecord.informationOnly}</p>
      {contractors.map(({ id, companyName }) => (
        <p key={id}>
          <Link
            href={`/contractors/${id}/record`}
            target="_blank"
            className={styles.strong}
          >
            {trackRecord.openOf(companyName)}
          </Link>
        </p>
      ))}
    </div>
  );
}
