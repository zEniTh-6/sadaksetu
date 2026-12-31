import type { Metadata } from "next";
import { issueReference } from "@/lib/issues";
import { readPage } from "@/lib/page";
import { messages } from "@/messages";
import { mapTiles } from "@/server/config";
import { readIssueId } from "@/server/issueId";
import { StaffScreen } from "@/session/StaffScreen";
import { ReportReview } from "./ReportReview";

type Props = PageProps<"/review/[id]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const reference = issueReference(readIssueId((await params).id));
  return { title: `${reference} · ${messages.app.name}` };
}

export default async function ReportPage({ params, searchParams }: Props) {
  const id = readIssueId((await params).id);
  const { page } = await searchParams;
  return (
    <StaffScreen
      role="OFFICER"
      title={issueReference(id)}
      back={{
        label: messages.report.back,
        href: `/review?page=${readPage(page)}`,
      }}
    >
      <ReportReview key={id} id={id} mapTiles={mapTiles()} />
    </StaffScreen>
  );
}
