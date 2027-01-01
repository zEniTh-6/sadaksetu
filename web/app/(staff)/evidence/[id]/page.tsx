import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { RepairEvidence } from "./RepairEvidence";

type Props = PageProps<"/evidence/[id]">;

const { evidence } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${evidence.titleOf(reference)} · ${messages.app.name}` };
}

export default async function EvidencePage({ params }: Props) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="OFFICER"
      title={evidence.titleOf(issueReference(id))}
      currentHref="/evidence"
      back={{ label: evidence.back, href: "/evidence" }}
    >
      <RepairEvidence key={id} id={id} role="OFFICER" />
    </StaffScreen>
  );
}
