import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { DisputeReview } from "./DisputeReview";

type Props = PageProps<"/disputes/[id]">;

const { disputes } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${disputes.titleOf(reference)} · ${messages.app.name}` };
}

export default async function DisputePage({ params }: Props) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="ADMIN"
      title={disputes.titleOf(issueReference(id))}
      currentHref="/disputes"
      back={{ label: disputes.title, href: "/disputes" }}
    >
      <DisputeReview key={id} id={id} />
    </StaffScreen>
  );
}
