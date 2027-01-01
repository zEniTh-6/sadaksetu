import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { IssueListName } from "@/lib/overview";
import { messages } from "@/messages";
import { StaffScreen } from "@/session/StaffScreen";
import { IssueList } from "./IssueList";

const { lists, overview } = messages;

export const metadata: Metadata = {
  title: `${overview.title} · ${messages.app.name}`,
};

export default async function IssueListPage({
  searchParams,
}: PageProps<"/overview/issues">) {
  const { list } = await searchParams;
  if (typeof list !== "string" || !Object.hasOwn(lists.reportTitles, list)) {
    notFound();
  }
  const name = list as IssueListName;
  return (
    <StaffScreen
      role="ADMIN"
      title={lists.reportTitles[name]}
      currentHref="/overview"
      back={{ label: overview.title, href: "/overview" }}
    >
      <IssueList key={name} list={name} />
    </StaffScreen>
  );
}
