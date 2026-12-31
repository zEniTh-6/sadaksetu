import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { AssignReport } from "./AssignReport";

type Props = PageProps<"/assign/[id]">;

const { assign } = messages;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${assign.titleOf(reference)} · ${messages.app.name}` };
}

export default async function AssignPage({ params, searchParams }: Props) {
  const id = readIssueId((await params).id);
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={assign.titleOf(issueReference(id))}
      currentHref="/assign"
      back={{ label: assign.back, href: `/assign?page=${readPage(page)}` }}
    >
      <AssignReport key={id} id={id} />
    </StaffScreen>
  );
}
