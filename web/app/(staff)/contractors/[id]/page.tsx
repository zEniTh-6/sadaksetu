import type { Metadata } from "next";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { ContractorDetails } from "./ContractorDetails";

const { contractors } = messages;

export const metadata: Metadata = {
  title: `${contractors.titleOf} · ${messages.app.name}`,
};

export default async function ContractorPage({
  params,
}: PageProps<"/contractors/[id]">) {
  const id = readIssueId((await params).id);
  return (
    <StaffScreen
      role="ADMIN"
      title={contractors.titleOf}
      currentHref="/contractors"
      back={{ label: contractors.title, href: "/contractors" }}
    >
      <ContractorDetails key={id} id={id} />
    </StaffScreen>
  );
}
