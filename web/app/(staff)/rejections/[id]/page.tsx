import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { RejectionReview } from "./RejectionReview";

type Props = PageProps<"/rejections/[id]">;

const { rejections } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${rejections.titleOf(reference)} · ${messages.app.name}` };
}

export default async function RejectionPage({ params }: Props) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="ADMIN"
      title={rejections.titleOf(issueReference(id))}
      currentHref="/rejections"
      back={{ label: rejections.title, href: "/rejections" }}
    >
      <RejectionReview key={id} id={id} />
    </StaffScreen>
  );
}
