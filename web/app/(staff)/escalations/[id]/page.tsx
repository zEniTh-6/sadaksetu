import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { EscalationReview } from "./EscalationReview";

type Props = PageProps<"/escalations/[id]">;

const { escalations } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${escalations.titleOf(reference)} · ${messages.app.name}` };
}

export default async function EscalationPage({ params }: Props) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="ADMIN"
      title={escalations.titleOf(issueReference(id))}
      currentHref="/escalations"
      back={{ label: escalations.title, href: "/escalations" }}
    >
      <EscalationReview key={id} id={id} />
    </StaffScreen>
  );
}
