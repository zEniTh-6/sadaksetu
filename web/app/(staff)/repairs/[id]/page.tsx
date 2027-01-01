import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { RepairEvidence } from "../../evidence/[id]/RepairEvidence";

type Props = PageProps<"/repairs/[id]">;

const { repairs } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${repairs.titleOf(reference)} · ${messages.app.name}` };
}

export default async function RepairPage({ params }: Props) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="ADMIN"
      title={repairs.titleOf(issueReference(id))}
      back={{ label: repairs.title, href: "/repairs" }}
    >
      <RepairEvidence key={id} id={id} role="ADMIN" />
    </StaffScreen>
  );
}
