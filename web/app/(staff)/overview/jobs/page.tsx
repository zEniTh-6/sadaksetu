import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { JobListName } from "@/lib/overview";
import { messages } from "@/messages";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { JobList } from "./JobList";

const { lists, overview } = messages;

export const metadata: Metadata = {
  title: `${overview.title} · ${messages.app.name}`,
};

const readId = (value: string | string[] | undefined) =>
  value === undefined ? undefined : readIssueId(String(value));

export default async function JobListPage({
  searchParams,
}: PageProps<"/overview/jobs">) {
  const { list, officer, contractor } = await searchParams;
  if (typeof list !== "string" || !Object.hasOwn(lists.jobTitles, list)) {
    notFound();
  }
  const filter = {
    list: list as JobListName,
    officer: readId(officer),
    contractor: readId(contractor),
  };
  return (
    <StaffScreen
      role="ADMIN"
      title={lists.jobTitles[filter.list]}
      currentHref="/overview"
      back={{ label: overview.title, href: "/overview" }}
    >
      <JobList {...filter} />
    </StaffScreen>
  );
}
